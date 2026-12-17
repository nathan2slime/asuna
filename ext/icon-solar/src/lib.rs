use nsh_core::prelude::*;

mod macros;

include!(concat!(env!("OUT_DIR"), "/solar.rs"));

pub use nsh_icon::{Icon, icon, icon_set, labeled_icon};

// The TSX side imports static strings instead of registering the entire set at startup.
#[native_module("icon-solar/native")]
pub fn register(_registry: &mut Registry) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solar_constants_are_native_icons() {
        icon_set!(Controls, [SolarIcons::CloseBold, SolarIcons::MinusBold]);
        assert_eq!(Controls::get("close-bold"), Some(CloseBold));
        assert_eq!(Controls::get("minus-bold"), Some(MinusBold));
        assert_eq!(Controls::get("heart-linear"), None);
        for heart in [
            HeartBold,
            HeartBoldDuotone,
            HeartBroken,
            HeartLineDuotone,
            HeartLinear,
            HeartOutline,
        ] {
            assert!(heart.data_uri().starts_with("data:image/svg+xml,%3Csvg"));
            assert!(heart.data_uri().contains("currentColor"));
        }
    }

    #[test]
    fn native_stroke_width_applies_to_lines_and_filled_shapes() {
        for icon in [HeartLinear, HeartBroken, HeartLineDuotone] {
            assert!(icon.data_uri().contains("stroke-width='1.5'"));
            assert_ne!(icon.src_with_stroke_width(2.25), icon.src());
        }
        for icon in [HeartBold, HeartBoldDuotone, HeartOutline] {
            assert!(icon.data_uri().contains("stroke='currentColor'"));
            assert!(icon.data_uri().contains("stroke-width='0'"));
            assert_ne!(icon.src_with_stroke_width(0.5), icon.src());
        }
    }

    #[test]
    fn native_stroke_width_updates_nested_widths() {
        let expected = QrCodeLinear
            .data_uri()
            .replace("stroke-width='1.5'", "stroke-width='2'")
            .replace("stroke-width='3'", "stroke-width='2'");
        assert_eq!(expected.matches("stroke-width='2'").count(), 4);
        assert_eq!(QrCodeLinear.src_with_stroke_width(2.0), expected.into());
    }

    #[cfg(feature = "all")]
    #[test]
    fn complete_set_uses_the_same_names_as_individual_constants() {
        assert!(ALL_ICONS.len() >= 10_000);
        assert!(ALL_ICONS.iter().all(|(slug, icon)| *slug == icon.name()));
    }
}
