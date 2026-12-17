#[macro_export]
macro_rules! define_solar_icons {
    (
        $(
            $name:ident => ($slug:literal, $svg:literal)
        ),* $(,)?
    ) => {
        /// Solar Icons by 480 Design, available as typed constants.
        #[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
        pub struct SolarIcons;

        #[allow(non_upper_case_globals)]
        impl SolarIcons {
            $(
                #[doc = concat!("Solar icon: ", $slug)]
                pub const $name: $crate::Icon =
                    $crate::Icon::new($slug, $svg);
            )*
        }

        $(
            #[allow(non_upper_case_globals)]
            pub const $name: $crate::Icon =
                SolarIcons::$name;
        )*

        #[cfg(feature = "all")]
        pub static ALL_ICONS: &[(&str, $crate::Icon)] = &[
            $(
                ($slug, SolarIcons::$name),
            )*
        ];
    };
}
