//! Android snapshots. Requires the accompanying Java service and manifest entry.
//! Call only after NSH has initialized ndk-context, on a worker thread.

use crate::desktop::{DetectionError, MediaSession, PlaybackState};
use jni::{
    JavaVM,
    objects::{JObject, JString, JValue},
};

fn call(method: &str) -> Result<String, DetectionError> {
    call_java("com.asuna.mediadetection.MediaDetectionService", method, None)
}

fn call_java(class_name: &str, method: &str, interval: Option<i64>) -> Result<String, DetectionError> {
    let run = || -> Result<String, Box<dyn std::error::Error>> {
        let context = ndk_context::android_context();
        // NSH owns both pointers for the lifetime of the process.
        let vm = unsafe { JavaVM::from_raw(context.vm().cast())? };
        let mut env = vm.attach_current_thread()?;
        let app = unsafe { JObject::from_raw(context.context().cast()) };
        let result = (|| -> jni::errors::Result<String> {
            // FindClass on an attached native thread cannot locate application classes.
            let loader = env
                .call_method(&app, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?
                .l()?;
            let name = env.new_string(class_name)?;
            let class = env
                .call_method(
                    &loader,
                    "loadClass",
                    "(Ljava/lang/String;)Ljava/lang/Class;",
                    &[JValue::Object(&name)],
                )?
                .l()?;
            let class = jni::objects::JClass::from(class);
            let value = if let Some(interval) = interval {
                env.call_static_method(class, method, "(Landroid/content/Context;J)Ljava/lang/String;", &[JValue::Object(&app), JValue::Long(interval)])?
            } else {
                env.call_static_method(class, method, "(Landroid/content/Context;)Ljava/lang/String;", &[JValue::Object(&app)])?
            };
            let value: JString = value.l()?.into();
            Ok(env.get_string(&value)?.into())
        })();
        if result.is_err() {
            let _ = env.exception_clear();
        }
        Ok(result?)
    };
    run().map_err(|e| DetectionError {
        operation: "Android media detection",
        source_id: None,
        detail: e.to_string(),
    })
}

pub fn background_monitor(method: &str, interval: Option<i64>) -> Result<String, DetectionError> {
    call_java("com.asuna.mediadetection.MediaMonitorService", method, interval)
}

pub fn sessions() -> Result<Vec<MediaSession>, DetectionError> {
    let raw = call("snapshot")?;
    let parse = || -> Result<Vec<MediaSession>, Box<dyn std::error::Error>> {
        let value: serde_json::Value = serde_json::from_str(&raw)?;
        if let Some(error) = value.get("error").and_then(|v| v.as_str()) {
            return Err(error.to_owned().into());
        }
        let entries = value
            .get("sessions")
            .and_then(|v| v.as_array())
            .ok_or("missing sessions")?;
        entries
            .iter()
            .map(|entry| {
                let string = |key: &str| entry.get(key).and_then(|v| v.as_str()).map(str::to_owned);
                Ok(MediaSession {
                    source_id: string("sourceId").ok_or("missing sourceId")?,
                    source_name: string("sourceName"),
                    state: match string("state").as_deref() {
                        Some("playing") => PlaybackState::Playing,
                        Some("paused") => PlaybackState::Paused,
                        Some("stopped") => PlaybackState::Stopped,
                        Some("changing") => PlaybackState::Changing,
                        _ => PlaybackState::Unknown,
                    },
                    title: string("title"),
                    artists: entry
                        .get("artists")
                        .and_then(|v| v.as_array())
                        .ok_or("missing artists")?
                        .iter()
                        .filter_map(|v| v.as_str().map(str::to_owned))
                        .collect(),
                    album: string("album"),
                })
            })
            .collect()
    };
    parse().map_err(|e| DetectionError {
        operation: "read Android media sessions",
        source_id: None,
        detail: e.to_string(),
    })
}

/// Whether this exact notification listener is enabled by the user.
pub fn has_access() -> Result<bool, DetectionError> {
    match call("hasAccess")?.as_str() {
        "true" => Ok(true),
        "false" => Ok(false),
        _ => Err(DetectionError {
            operation: "check notification access",
            source_id: None,
            detail: "invalid response".into(),
        }),
    }
}

/// Opens the system notification-listener settings; this does not grant access.
pub fn open_settings() -> Result<(), DetectionError> {
    let result = call("openSettings")?;
    if result == "ok" {
        Ok(())
    } else {
        Err(DetectionError {
            operation: "open notification settings",
            source_id: None,
            detail: result,
        })
    }
}
