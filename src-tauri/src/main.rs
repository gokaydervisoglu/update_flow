// Windows'ta release derlemede konsol penceresi açılmasını engeller
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    updateflow_lib::run()
}
