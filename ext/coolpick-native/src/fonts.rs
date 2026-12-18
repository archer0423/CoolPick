//! The system's font families, for the settings' interface font.

/// The families installed on the system, sorted, each once.
///
/// Windows reads GDI's font table, Linux `fc-list`, and macOS CoreText's
/// collection of every family. On a system where no list can be read, the
/// answer is empty, and the settings show the system default only.
pub fn families() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        windows_families()
    }
    #[cfg(target_os = "linux")]
    {
        linux_families()
    }
    #[cfg(target_os = "macos")]
    {
        macos_families()
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
    {
        Vec::new()
    }
}

/// Windows: DirectWrite's collection of every installed family.
///
/// GDI's enumeration offers faces — "Segoe UI Bold", "@HONOR Sans CN" —
/// each face's name, not its family's. The text engine resolves a family
/// name, so a face name like "@HONOR Sans CN Bold" finds no family and
/// draws whatever it falls back to. DirectWrite's collection names the
/// families as the engine resolves them: "Segoe UI", "HONOR Sans CN".
#[cfg(target_os = "windows")]
fn windows_families() -> Vec<String> {
    use windows::Win32::Graphics::DirectWrite::{
        DWriteCreateFactory, DWRITE_FACTORY_TYPE, IDWriteFactory,
    };

    let Ok(factory) = (unsafe { DWriteCreateFactory::<IDWriteFactory>(DWRITE_FACTORY_TYPE(0)) }) else {
        return Vec::new();
    };
    let mut collection = None;
    if unsafe { factory.GetSystemFontCollection(&mut collection, false) }.is_err() {
        return Vec::new();
    }
    let collection = match collection {
        Some(collection) => collection,
        None => return Vec::new(),
    };

    let count = unsafe { collection.GetFontFamilyCount() };
    let mut out = Vec::with_capacity(count as usize);
    for i in 0..count {
        // Each family's name as the engine resolves it; index 0 is its
        // name in the system's locale.
        let family = match unsafe { collection.GetFontFamily(i) } {
            Ok(family) => family,
            Err(_) => continue,
        };
        let names = match unsafe { family.GetFamilyNames() } {
            Ok(names) => names,
            Err(_) => continue,
        };
        let length = match unsafe { names.GetStringLength(0) } {
            Ok(length) => length as usize,
            Err(_) => continue,
        };
        let mut buffer = vec![0u16; length + 1];
        if unsafe { names.GetString(0, &mut buffer) }.is_err() {
            continue;
        }
        let len = buffer.iter().position(|c| *c == 0).unwrap_or(buffer.len());
        let name = String::from_utf16_lossy(&buffer[..len]);
        if !name.is_empty() && !name.starts_with('@') {
            out.push(name);
        }
    }
    out.sort();
    out.dedup();
    out
}

/// Windows: a test that the enumeration finds the system's fonts, with
/// their names as text and not as the UTF-16 units' numbers.
#[cfg(target_os = "windows")]
#[test]
fn windows_families_lists_installed_fonts() {
    let families = families();
    assert!(!families.is_empty(), "the system has fonts: {families:?}");
    assert!(
        families.len() > 10,
        "a desktop system has many fonts: {families:?}",
    );
    // A family name is text: no name is a string of digits alone.
    assert!(
        families.iter().any(|name| name.chars().any(|c| c.is_alphabetic())),
        "the names are text, not the UTF-16 units' numbers: {families:?}",
    );
}

/// Linux: `fc-list`'s families, one a line, comma-separated by family.
#[cfg(target_os = "linux")]
fn linux_families() -> Vec<String> {
    let Ok(output) = std::process::Command::new("fc-list").args([":", "family"]).output() else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut seen: Vec<String> = Vec::new();
    for line in text.lines() {
        for family in line.split(',') {
            let name = family.trim();
            if !name.is_empty() && !seen.contains(&name.to_string()) {
                seen.push(name.to_string());
            }
        }
    }
    seen.sort();
    seen
}

/// macOS: CoreText's collection of every installed family.
#[cfg(target_os = "macos")]
fn macos_families() -> Vec<String> {
    use core_text::font_collection::CFFontCollection;

    let Ok(collection) = CFFontCollection::new_for_all_families() else {
        return Vec::new();
    };
    let mut seen: Vec<String> = Vec::new();
    for name in collection.family_names() {
        let name = name.to_string();
        if !name.is_empty() && !seen.contains(&name) {
            seen.push(name);
        }
    }
    seen.sort();
    seen
}