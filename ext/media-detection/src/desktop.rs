//! Blocking snapshots of desktop media sessions. No audio capture is performed.

use std::fmt;

#[cfg(windows)]
mod vlc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlaybackState {
    Playing,
    Paused,
    Stopped,
    Changing,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MediaSession {
    /// MPRIS bus name, Windows application ID, or vlc.exe:<pid> for legacy VLC.
    pub source_id: String,
    /// Human-readable player identity, when available.
    pub source_name: Option<String>,
    pub state: PlaybackState,
    pub title: Option<String>,
    pub artists: Vec<String>,
    pub album: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DetectionError {
    pub operation: &'static str,
    pub source_id: Option<String>,
    pub detail: String,
}

impl DetectionError {
    fn new(operation: &'static str, source_id: Option<&str>, error: impl fmt::Display) -> Self {
        Self {
            operation,
            source_id: source_id.map(str::to_owned),
            detail: error.to_string(),
        }
    }
}

impl fmt::Display for DetectionError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.operation)?;
        if let Some(source) = &self.source_id {
            write!(f, " ({source})")?;
        }
        write!(f, ": {}", self.detail)
    }
}

impl std::error::Error for DetectionError {}

fn nonempty(value: &str) -> Option<String> {
    if value.is_empty() {
        None
    } else {
        Some(value.to_owned())
    }
}

/// Enumerates sessions, including paused and stopped ones. An empty vector means
/// no sessions were found. If any session cannot be read, the whole snapshot
/// fails rather than silently returning incomplete information. Sessions can
/// disappear or change between individual platform calls.
///
/// This function blocks; call it on a worker thread in asynchronous or UI code.
#[cfg(target_os = "linux")]
pub fn sessions() -> Result<Vec<MediaSession>, DetectionError> {
    use mpris::{PlaybackStatus, PlayerFinder};

    let finder =
        PlayerFinder::new().map_err(|e| DetectionError::new("connect to MPRIS", None, e))?;
    let players = finder
        .find_all()
        .map_err(|e| DetectionError::new("enumerate MPRIS players", None, e))?;
    players
        .into_iter()
        .map(|player| {
            let id = player.bus_name();
            let state = match player
                .get_playback_status()
                .map_err(|e| DetectionError::new("read playback state", Some(id), e))?
            {
                PlaybackStatus::Playing => PlaybackState::Playing,
                PlaybackStatus::Paused => PlaybackState::Paused,
                PlaybackStatus::Stopped => PlaybackState::Stopped,
            };
            let metadata = player
                .get_metadata()
                .map_err(|e| DetectionError::new("read metadata", Some(id), e))?;
            Ok(MediaSession {
                source_id: id.to_owned(),
                source_name: nonempty(player.identity()),
                state,
                title: metadata.title().and_then(nonempty),
                artists: metadata
                    .artists()
                    .unwrap_or_default()
                    .into_iter()
                    .filter_map(nonempty)
                    .collect(),
                album: metadata.album_name().and_then(nonempty),
            })
        })
        .collect()
}

#[cfg(target_os = "windows")]
pub fn sessions() -> Result<Vec<MediaSession>, DetectionError> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };

    use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize};

    // Each snapshot runs on a fresh worker. Both WinRT and Core Audio need COM.
    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            unsafe { RoUninitialize() };
        }
    }
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }
        .map_err(|e| DetectionError::new("initialize Windows Runtime", None, e))?;
    let _apartment = Apartment;

    let manager = Manager::RequestAsync()
        .and_then(|op| op.get())
        .map_err(|e| DetectionError::new("request media session manager", None, e))?;
    let sessions = manager
        .GetSessions()
        .map_err(|e| DetectionError::new("enumerate media sessions", None, e))?;
    let count = sessions
        .Size()
        .map_err(|e| DetectionError::new("count media sessions", None, e))?;
    let mut result = Vec::with_capacity(count as usize);
    for index in 0..count {
        let session = sessions
            .GetAt(index)
            .map_err(|e| DetectionError::new("read media session", None, e))?;
        let id = session
            .SourceAppUserModelId()
            .map_err(|e| DetectionError::new("read source ID", None, e))?
            .to_string_lossy();
        let status = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map_err(|e| DetectionError::new("read playback state", Some(&id), e))?;
        let state = match status {
            Status::Playing => PlaybackState::Playing,
            Status::Paused => PlaybackState::Paused,
            Status::Stopped | Status::Closed => PlaybackState::Stopped,
            Status::Changing => PlaybackState::Changing,
            _ => PlaybackState::Unknown,
        };
        let properties = session
            .TryGetMediaPropertiesAsync()
            .and_then(|op| op.get())
            .map_err(|e| DetectionError::new("read metadata", Some(&id), e))?;
        let title = properties
            .Title()
            .map_err(|e| DetectionError::new("read title", Some(&id), e))?
            .to_string_lossy();
        let artist = properties
            .Artist()
            .map_err(|e| DetectionError::new("read artist", Some(&id), e))?
            .to_string_lossy();
        let album = properties
            .AlbumTitle()
            .map_err(|e| DetectionError::new("read album", Some(&id), e))?
            .to_string_lossy();
        result.push(MediaSession {
            source_id: id,
            source_name: None,
            state,
            title: nonempty(&title),
            artists: nonempty(&artist).into_iter().collect(),
            album: nonempty(&album),
        });
    }
    vlc::supplement(&mut result);
    Ok(result)
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn sessions() -> Result<Vec<MediaSession>, DetectionError> {
    Err(DetectionError::new(
        "enumerate media sessions",
        None,
        "unsupported operating system",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    #[ignore = "requires a media file open in VLC on Windows"]
    fn detects_open_vlc_media() {
        let snapshot = sessions().unwrap();
        let vlc = snapshot
            .iter()
            .find(|s| s.source_id.to_ascii_lowercase().contains("vlc"));
        let vlc = vlc.expect("VLC missing from the Windows snapshot");
        assert!(vlc.title.as_ref().is_some_and(|title| !title.is_empty()));
        println!("VLC: {:?}, title present", vlc.state);
    }

    #[test]
    fn empty_metadata_is_absent() {
        assert_eq!(nonempty(""), None);
        assert_eq!(nonempty("song"), Some("song".to_owned()));
    }

    #[test]
    fn error_includes_operation_and_source() {
        let error = DetectionError::new("read metadata", Some("player"), "disconnected");
        assert_eq!(error.to_string(), "read metadata (player): disconnected");
    }
}
