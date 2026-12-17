use nsh_core::prelude::*;

#[native_module("camera-native")]
fn native(registry: &mut Registry) {
    registry.module::<DesktopCamera>();
}

#[module]
pub struct DesktopCamera;

#[module]
impl DesktopCamera {
    /// Returns { cameras: [{ id, name }], error?: string } as JSON.
    pub fn list() -> String {
        #[cfg(windows)]
        {
            windows_camera::list()
        }
        #[cfg(not(windows))]
        {
            r#"{"cameras":[],"error":"Native desktop preview is Windows-only"}"#.into()
        }
    }

    pub fn available() -> bool {
        #[cfg(windows)]
        {
            windows_camera::count() > 0
        }
        #[cfg(not(windows))]
        {
            false
        }
    }

    pub fn count() -> u32 {
        #[cfg(windows)]
        {
            windows_camera::count()
        }
        #[cfg(not(windows))]
        {
            0
        }
    }
}

// Must be at the crate root, not inside windows_camera.
#[cfg(windows)]
#[native_components(windows)]
fn components(components: &nsh_platform_windows::Components) {
    use std::rc::Rc;
    components.register(
        "asuna.camera",
        Rc::new(|context| Box::new(windows_camera::CameraSurface::new(context))),
    );
}

#[cfg(windows)]
mod windows_camera {
    use std::{
        cell::RefCell,
        mem::ManuallyDrop,
        sync::{
            mpsc::{self, Receiver, Sender, TryRecvError},
            Arc, Mutex,
        },
        thread,
        time::{Duration, Instant},
    };

    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use image::codecs::jpeg::JpegEncoder;
    use nokhwa::{
        pixel_format::RgbFormat,
        utils::{ApiBackend, CameraFormat, CameraIndex, FrameFormat,
            RequestedFormat, RequestedFormatType, Resolution},
        Camera,
    };
    use nsh_core::JsonValue;
    use nsh_platform_windows::{
        windows::Win32::Graphics::{
            Direct2D::{
                Common::{D2D_RECT_F, D2D_SIZE_U, D2D1_ALPHA_MODE_IGNORE,
                    D2D1_PIXEL_FORMAT},
                ID2D1Bitmap1, ID2D1DeviceContext,
                D2D1_BITMAP_OPTIONS_NONE, D2D1_BITMAP_PROPERTIES1,
                D2D1_INTERPOLATION_MODE_LINEAR,
            },
            Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM,
        },
        ComponentContext, NativeComponent,
    };
    use serde_json::json;

    fn device_id(index: &CameraIndex) -> String {
        match index {
            CameraIndex::Index(id) => format!("index:{id}"),
            CameraIndex::String(id) => format!("string:{id}"),
        }
    }

    pub(super) fn list() -> String {
        match nokhwa::query(ApiBackend::Auto) {
            Ok(devices) => {
                let cameras: Vec<_> = devices.iter().map(|device| json!({
                    "id": device_id(device.index()),
                    "name": device.human_name(),
                })).collect();
                json!({ "cameras": cameras }).to_string()
            }
            Err(error) => json!({
                "cameras": [],
                "error": error.to_string(),
            }).to_string(),
        }
    }

    pub(super) fn count() -> u32 {
        nokhwa::query(ApiBackend::Auto)
            .map(|devices| devices.len() as u32)
            .unwrap_or(0)
    }

    #[derive(Clone, PartialEq, Eq)]
    struct Request {
        id: String,
        token: u64,
    }

    enum Command {
        Select(Option<Request>),
        Capture(u64),
        Shutdown,
    }

    struct Frame {
        token: u64,
        sequence: u64,
        width: u32,
        height: u32,
        bgra: Vec<u8>,
    }

    // Only the latest complete frame is retained. The UI never waits for
    // camera I/O or JPEG encoding.
    type Latest = Arc<Mutex<Option<Arc<Frame>>>>;

    struct BitmapCache {
        context: ID2D1DeviceContext,
        bitmap: ID2D1Bitmap1,
        width: u32,
        height: u32,
        sequence: u64,
    }

    pub(super) struct CameraSurface {
        tx: Sender<Command>,
        latest: Latest,
        request: Option<Request>,
        bitmap: RefCell<Option<BitmapCache>>,
        context: ComponentContext,
    }

    impl CameraSurface {
        pub(super) fn new(context: ComponentContext) -> Self {
            let (tx, rx) = mpsc::channel();
            let latest: Latest = Arc::new(Mutex::new(None));
            let worker_latest = Arc::clone(&latest);
            let worker_context = context.clone();

            // The Camera is created and destroyed on this worker. Direct2D
            // resources stay on NSH's UI thread.
            thread::spawn(move || worker(rx, worker_latest, worker_context));

            Self {
                tx,
                latest,
                request: None,
                bitmap: RefCell::new(None),
                context,
            }
        }
    }

    impl Drop for CameraSurface {
        fn drop(&mut self) {
            // Do not join on the UI thread: a camera driver can block.
            let _ = self.tx.send(Command::Shutdown);
        }
    }

    impl NativeComponent for CameraSurface {
        fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
            if name != "request" {
                return;
            }

            let request = value.and_then(|v| {
                Some(Request {
                    id: v.get("id")?.as_str()?.to_owned(),
                    token: v.get("token")?.as_u64()?,
                })
            });

            if self.request == request {
                return;
            }

            self.request = request.clone();
            self.bitmap.get_mut().take();
            let _ = self.tx.send(Command::Select(request));
            self.context.redraw();
        }

        fn command(&mut self, name: &str, args: &JsonValue) {
            if name == "capture" {
                if let Some(token) = args.get("token").and_then(|v| v.as_u64()) {
                    let _ = self.tx.send(Command::Capture(token));
                }
            }
        }

        fn draw(&self, dc: &ID2D1DeviceContext, size: (f32, f32)) {
            let Some(request) = self.request.as_ref() else {
                return;
            };
            // Pair the frame with the currently selected request so a stale
            // frame from the previous webcam is never drawn.
            let frame = self.latest.lock().unwrap().clone();
            let Some(frame) = frame else {
                return;
            };
            if frame.token != request.token {
                return;
            }

            if size.0 <= 0.0 || size.1 <= 0.0 {
                return;
            }

            let mut cache = self.bitmap.borrow_mut();
            let needs_bitmap = cache.as_ref().map_or(true, |bitmap| {
                bitmap.width != frame.width
                    || bitmap.height != frame.height
                    || &bitmap.context != dc
            });

            // SAFETY: frame.bgra is valid and tightly packed for these calls.
            // The Direct2D objects are used only on NSH's render thread.
            unsafe {
                if needs_bitmap {
                    let props = D2D1_BITMAP_PROPERTIES1 {
                        pixelFormat: D2D1_PIXEL_FORMAT {
                            format: DXGI_FORMAT_B8G8R8A8_UNORM,
                            alphaMode: D2D1_ALPHA_MODE_IGNORE,
                        },
                        dpiX: 96.0,
                        dpiY: 96.0,
                        bitmapOptions: D2D1_BITMAP_OPTIONS_NONE,
                        colorContext: ManuallyDrop::new(None),
                    };

                    let Ok(bitmap) = dc.CreateBitmap(
                        D2D_SIZE_U { width: frame.width, height: frame.height },
                        Some(frame.bgra.as_ptr().cast()),
                        frame.width * 4,
                        &props,
                    ) else {
                        cache.take();
                        return;
                    };

                    *cache = Some(BitmapCache {
                        context: dc.clone(),
                        bitmap,
                        width: frame.width,
                        height: frame.height,
                        sequence: frame.sequence,
                    });
                }

                let Some(bitmap) = cache.as_mut() else { return; };

                if bitmap.sequence != frame.sequence {
                    if bitmap.bitmap.CopyFromMemory(
                        None, frame.bgra.as_ptr().cast(), frame.width * 4,
                    ).is_err() {
                        cache.take();
                        return;
                    }
                    bitmap.sequence = frame.sequence;
                }

                // Preserve the original aspect ratio (object-fit: contain).
                let scale = (size.0 / frame.width as f32)
                    .min(size.1 / frame.height as f32);
                let w = frame.width as f32 * scale;
                let h = frame.height as f32 * scale;
                let x = (size.0 - w) / 2.0;
                let y = (size.1 - h) / 2.0;
                let rect = D2D_RECT_F {
                    left: x, top: y, right: x + w, bottom: y + h,
                };

                dc.DrawBitmap(
                    &bitmap.bitmap, Some(&rect), 1.0,
                    D2D1_INTERPOLATION_MODE_LINEAR, None, None,
                );
            }
        }
    }

    fn open_camera(id: &str) -> Result<Camera, String> {
        let devices = nokhwa::query(ApiBackend::Auto)
            .map_err(|error| error.to_string())?;

        let index = devices.iter()
            .find(|device| device_id(device.index()) == id)
            .map(|device| device.index().clone())
            .ok_or_else(|| "The selected camera is no longer available.".to_string())?;

        // Prefer a sensible format rather than maximum resolution.
        let mut last_error = String::new();
        for pixel_format in [FrameFormat::MJPEG, FrameFormat::YUYV, FrameFormat::NV12] {
            let format = RequestedFormat::new::<RgbFormat>(
                RequestedFormatType::Closest(CameraFormat::new(
                    Resolution::new(1280, 720), pixel_format, 30,
                )),
            );

            match Camera::new(index.clone(), format) {
                Ok(mut camera) => match camera.open_stream() {
                    Ok(()) => return Ok(camera),
                    Err(error) => last_error = error.to_string(),
                },
                Err(error) => last_error = error.to_string(),
            }
        }

        let format = RequestedFormat::new::<RgbFormat>(
RequestedFormatType::HighestFrameRate(30),        );
        match Camera::new(index, format) {
    Ok(mut camera) => {
        camera.open_stream()
            .map_err(|error| error.to_string())?;

        Ok(camera)
    }
    Err(error) => Err(format!(
        "{error}; previous attempt: {last_error}"
    )),
}
    }

    fn read_frame(camera: &mut Camera, sequence: u64, token: u64) -> Result<Frame, String> {
        let raw = camera.frame().map_err(|error| error.to_string())?;
        let rgb = raw.decode_image::<RgbFormat>()
            .map_err(|error| error.to_string())?;

        let (width, height) = rgb.dimensions();
        let mut bgra = Vec::with_capacity(width as usize * height as usize * 4);

        for p in rgb.as_raw().chunks_exact(3) {
            bgra.extend_from_slice(&[p[2], p[1], p[0], 255]);
        }

        Ok(Frame { token, sequence, width, height, bgra })
    }

    fn encode_photo(frame: &Frame) -> Result<String, String> {
        let mut rgb = Vec::with_capacity(frame.width as usize * frame.height as usize * 3);
        for p in frame.bgra.chunks_exact(4) {
            rgb.extend_from_slice(&[p[2], p[1], p[0]]);
        }

        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 92)
            .encode(&rgb, frame.width, frame.height, image::ExtendedColorType::Rgb8)
            .map_err(|error| error.to_string())?;

        Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(jpeg)))
    }

    fn stop(camera: &mut Option<Camera>, latest: &Latest, context: &ComponentContext) {
        if let Some(mut camera) = camera.take() {
            let _ = camera.stop_stream();
        }
        *latest.lock().unwrap() = None;
        context.redraw();
    }

    fn worker(rx: Receiver<Command>, latest: Latest, context: ComponentContext) {
        let mut camera: Option<Camera> = None;
        let mut active: Option<Request> = None;
        let mut sequence = 0_u64;
        let mut ready = false;

        loop {
            // Wait for commands when inactive; poll between camera frames.
            let command = if camera.is_none() {
                match rx.recv() {
                    Ok(command) => Some(command),
                    Err(_) => break,
                }
            } else {
                match rx.try_recv() {
                    Ok(command) => Some(command),
                    Err(TryRecvError::Empty) => None,
                    Err(TryRecvError::Disconnected) => break,
                }
            };

            match command {
                Some(Command::Shutdown) => break,
                Some(Command::Select(request)) => {
                    stop(&mut camera, &latest, &context);
                    active = request;
                    ready = false;

                    if let Some(request) = active.as_ref() {
                        match open_camera(&request.id) {
                            Ok(opened) => camera = Some(opened),
                            Err(message) => {
                                context.emit("cameraError", json!({
                                    "token": request.token, "message": message,
                                }));
                            }
                        }
                    }
                    continue;
                }
                Some(Command::Capture(token)) => {
                    if active.as_ref().map(|r| r.token) != Some(token) {
                        continue;
                    }
                    let frame = latest.lock().unwrap().clone();
                    let result = frame.as_ref()
                        .filter(|frame| frame.token == token)
                        .ok_or_else(|| "The camera is not ready.".to_string())
                        .and_then(|frame| encode_photo(frame));

                    match result {
                        Ok(url) => {
                            stop(&mut camera, &latest, &context);
                            active = None;
                            context.emit("photo", json!({ "token": token, "url": url }));
                        }
                        Err(message) => context.emit("cameraError", json!({
                            "token": token, "message": message,
                        })),
                    }
                    continue;
                }
                None => {}
            }

            let started = Instant::now();
            let (Some(opened), Some(request)) = (camera.as_mut(), active.as_ref()) else {
                continue;
            };
            let token = request.token;
            sequence = sequence.wrapping_add(1);
            match read_frame(opened, sequence, token) {
                Ok(frame) => {
                    *latest.lock().unwrap() = Some(Arc::new(frame));
                    context.redraw();
                    if !ready {
                        ready = true;
                        context.emit("ready", json!({ "token": token }));
                    }
                }
                Err(message) => {
                    stop(&mut camera, &latest, &context);
                    active = None;
                    context.emit("cameraError", json!({
                        "token": token, "message": message,
                    }));
                }
            }

            // Limit redraws to roughly 30fps without adding a fixed delay
            // on top of a camera read that already took a full frame period.
            let remaining = Duration::from_millis(33).saturating_sub(started.elapsed());
            if !remaining.is_zero() {
                thread::sleep(remaining);
            }
        }

        stop(&mut camera, &latest, &context);
    }
}
