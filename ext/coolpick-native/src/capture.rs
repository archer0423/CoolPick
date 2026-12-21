//! Screen capture and pixel sampling, per platform.
//!
//! The screen is captured once, when the picker opens, into memory: the
//! overlay the picker draws is never sampled, since every pixel comes from
//! the picture taken before it opened.

/// A display of the screen, in points: the coordinates the app's views use.
#[derive(Debug, Clone)]
pub struct DisplayInfo {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    /// Pixels per point (1 on a 100% display, 1.5 at 150%).
    pub scale: f64,
    pub primary: bool,
}

/// One pixel, in the app's points.
#[derive(Debug, Clone)]
pub struct Pixel {
    pub x: i32,
    pub y: i32,
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Pixel {
    pub fn hex(&self) -> String {
        format!("#{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }
}

/// The screen as it was when the picker opened.
pub struct Shot {
    displays: Vec<Captured>,
}

/// One display as it was captured: its frame in points, and its pixels in
/// physical ones. The buffer's rows are as wide as the scaled display, so a
/// row steps by `stride`, never by the logical point width.
struct Captured {
    info: DisplayInfo,
    /// Four bytes to the pixel, top row first.
    pixels: Vec<u8>,
    /// Pixels in one row of the buffer, equal for a 100% display to `info.width`.
    stride: usize,
}

impl Shot {
    pub fn capture() -> Result<Self, String> {
        let mut shots = Vec::new();
        for info in displays() {
            let (pixels, stride) = capture_rect(info.x, info.y, info.width, info.height)?;
            shots.push(Captured { info, pixels, stride });
        }
        if shots.is_empty() {
            return Err("there is no display to capture".into());
        }
        Ok(Shot { displays: shots })
    }

    pub fn displays(&self) -> Vec<DisplayInfo> {
        self.displays.iter().map(|c| c.info.clone()).collect()
    }

    /// The pixel at `(x, y)` in points, from the display it falls on.
    pub fn pixel(&self, x: i32, y: i32) -> Option<Pixel> {
        for captured in &self.displays {
            let d = &captured.info;
            if x >= d.x && x < d.x + d.width as i32 && y >= d.y && y < d.y + d.height as i32 {
                let px = (((x - d.x) as f64) * d.scale) as usize;
                let py = (((y - d.y) as f64) * d.scale) as usize;
                // Rows are physical, so they step by the buffer's own width:
                // the display's logical width would shear the picture at
                // every scale above 100%.
                let i = (py * captured.stride + px) * 4;
                if i + 4 > captured.pixels.len() {
                    return None;
                }
                let (a, b, c) = (captured.pixels[i], captured.pixels[i + 1], captured.pixels[i + 2]);
                // Windows' DIBs are BGRA; the others RGBA.
                let (r, g, b) = if cfg!(target_os = "windows") {
                    (c, b, a)
                } else {
                    (a, b, c)
                };
                return Some(Pixel { x, y, r, g, b });
            }
        }
        None
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use super::DisplayInfo;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT, TRUE};
    use windows::core::BOOL;
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CAPTUREBLT, CreateCompatibleBitmap,
        CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, EnumDisplayMonitors, GetDC,
        GetDIBits, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW, ReleaseDC, SRCCOPY, SelectObject,
    };
    use windows::Win32::UI::WindowsAndMessaging::MONITORINFOF_PRIMARY;
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};

    unsafe extern "system" fn each_monitor(
        monitor: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let list = unsafe { &mut *(lparam.0 as *mut Vec<HMONITOR>) };
        list.push(monitor);
        TRUE
    }

    /// The displays, in points: what NSH lays views out in on Windows, which
    /// is physical pixels over the display's DPI scale.
    pub fn displays() -> Vec<DisplayInfo> {
        let mut monitors: Vec<HMONITOR> = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(
                None,
                None,
                Some(each_monitor),
                LPARAM(&mut monitors as *mut Vec<HMONITOR> as isize),
            );
        }
        monitors
            .into_iter()
            .filter_map(|monitor| unsafe {
                let mut info = MONITORINFOEXW::default();
                info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
                if !GetMonitorInfoW(monitor, &mut info.monitorInfo).as_bool() {
                    return None;
                }
                let rect = info.monitorInfo.rcMonitor;
                let mut dpi_x = 96u32;
                let mut dpi_y = 96u32;
                if GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y).is_err() {
                    dpi_x = 96;
                }
                let scale = dpi_x as f64 / 96.0;
                let primary = info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0;
                let origin = if primary {
                    (rect.left, rect.top)
                } else {
                    (0, 0)
                };
                Some(DisplayInfo {
                    // Points, from the primary display's top left, as NSH's
                    // window coordinates are.
                    x: ((rect.left - origin.0) as f64 / scale) as i32,
                    y: ((rect.top - origin.1) as f64 / scale) as i32,
                    width: ((rect.right - rect.left) as f64 / scale) as u32,
                    height: ((rect.bottom - rect.top) as f64 / scale) as u32,
                    scale,
                    primary,
                })
            })
            .collect()
    }

    /// The pixels of a rectangle of the screen and the pixels in one of its
    /// rows, BGRA top row first: it captures in physical pixels, so the
    /// rectangle is scaled by the DPI of the display it is on.
    pub fn capture_rect(
        x: i32,
        y: i32,
        width: u32,
        height: u32,
    ) -> Result<(Vec<u8>, usize), String> {
        let (x, y, width, height) = to_physical(x, y, width, height);
        let (w, h) = (width as i32, height as i32);
        unsafe {
            let screen = GetDC(None);
            if screen.is_invalid() {
                return Err("the screen's device context is unavailable".into());
            }
            let memory = CreateCompatibleDC(Some(screen));
            let bitmap = CreateCompatibleBitmap(screen, w, h);
            let previous = SelectObject(memory, bitmap.into());
            let _ = BitBlt(memory, 0, 0, w, h, Some(screen), x, y, SRCCOPY | CAPTUREBLT);
            let mut info = BITMAPINFO::default();
            info.bmiHeader = BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            };
            let mut buffer = vec![0u8; (w * h * 4) as usize];
            let copied = GetDIBits(
                memory,
                bitmap,
                0,
                h as u32,
                Some(buffer.as_mut_ptr() as *mut _),
                &mut info,
                DIB_RGB_COLORS,
            );
            SelectObject(memory, previous);
            let _ = DeleteObject(bitmap.into());
            let _ = DeleteDC(memory);
            ReleaseDC(Some(HWND(std::ptr::null_mut())), screen);
            if copied == 0 {
                Err("the screen's pixels could not be read".into())
            } else {
                Ok((buffer, w as usize))
            }
        }
    }

    /// A rectangle in points as physical pixels, by the scale of the display
    /// its top left corner is on.
    fn to_physical(x: i32, y: i32, width: u32, height: u32) -> (i32, i32, u32, u32) {
        let scale = displays()
            .into_iter()
            .find(|d| x >= d.x && x < d.x + d.width as i32 && y >= d.y && y < d.y + d.height as i32)
            .map(|d| d.scale)
            .unwrap_or(1.0);
        (
            (x as f64 * scale) as i32,
            (y as f64 * scale) as i32,
            (width as f64 * scale).round() as u32,
            (height as f64 * scale).round() as u32,
        )
    }
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
mod platform {
    use super::DisplayInfo;

    /// The displays, in points: xcap reports pixels, divided by the scale.
    pub fn displays() -> Vec<DisplayInfo> {
        let Ok(monitors) = xcap::Monitor::all() else {
            return Vec::new();
        };
        let primary = monitors
            .iter()
            .find(|m| m.is_primary().unwrap_or(false))
            .map(|m| {
                let s = m.scale_factor().unwrap_or(1.0);
                (m.x().unwrap_or(0) as f64 / s, m.y().unwrap_or(0) as f64 / s)
            })
            .unwrap_or((0.0, 0.0));
        monitors
            .into_iter()
            .map(|m| {
                let s = m.scale_factor().unwrap_or(1.0) as f64;
                DisplayInfo {
                    x: (m.x().unwrap_or(0) as f64 / s - primary.0) as i32,
                    y: (m.y().unwrap_or(0) as f64 / s - primary.1) as i32,
                    width: (m.width().unwrap_or(0) as f64 / s) as u32,
                    height: (m.height().unwrap_or(0) as f64 / s) as u32,
                    scale: s,
                    primary: m.is_primary().unwrap_or(false),
                }
            })
            .collect()
    }

    /// The pixels of a rectangle of the screen and the pixels in one of its
    /// rows, RGBA: the display it falls on is captured, then the rectangle
    /// cut from it.
    pub fn capture_rect(
        x: i32,
        y: i32,
        width: u32,
        height: u32,
    ) -> Result<(Vec<u8>, usize), String> {
        let monitors = xcap::Monitor::all().map_err(|e| e.to_string())?;
        let monitor = monitors
            .into_iter()
            .find(|m| {
                let s = m.scale_factor().unwrap_or(1.0);
                let mx = (m.x().unwrap_or(0) as f64 / s) as i32;
                let my = (m.y().unwrap_or(0) as f64 / s) as i32;
                let mw = (m.width().unwrap_or(0) as f64 / s) as i32;
                let mh = (m.height().unwrap_or(0) as f64 / s) as i32;
                x >= mx && x < mx + mw && y >= my && y < my + mh
            })
            .ok_or("the point is on no display")?;
        let image = monitor.capture_image().map_err(|e| e.to_string())?;
        let scale = monitor.scale_factor().unwrap_or(1.0);
        let origin_x = monitor.x().unwrap_or(0) as f64;
        let origin_y = monitor.y().unwrap_or(0) as f64;
        let px = ((x as f64 - origin_x).max(0.0) * scale as f64) as u32;
        let py = ((y as f64 - origin_y).max(0.0) * scale as f64) as u32;
        let pw = ((width as f64) * scale as f64) as u32;
        let ph = ((height as f64) * scale as f64) as u32;
        let (iw, ih) = (image.width(), image.height());
        let cols = (px + pw).min(iw).saturating_sub(px) as usize;
        let mut buffer = Vec::with_capacity((pw * ph * 4) as usize);
        for row in py..(py + ph).min(ih) {
            for col in px..px + cols as u32 {
                let p = image.get_pixel(col, row);
                buffer.extend_from_slice(&[p[0], p[1], p[2], p[3]]);
            }
        }
        Ok((buffer, cols))
    }
}

pub use platform::{capture_rect, displays};

#[cfg(test)]
mod tests {
    use super::*;

    /// A shot of an 8 × 6 point display at `scale` whose every physical
    /// pixel's three color bytes carry the same number, so the BGRA swap
    /// cannot matter: `value` names each pixel by where it sits.
    fn shot(scale: f64, value: fn(usize, usize) -> usize) -> Shot {
        let pw = (8.0 * scale).round() as usize;
        let ph = (6.0 * scale).round() as usize;
        let mut pixels = vec![0u8; pw * ph * 4];
        for row in 0..ph {
            for col in 0..pw {
                let v = value(col, row) as u8;
                let i = (row * pw + col) * 4;
                pixels[i] = v;
                pixels[i + 1] = v;
                pixels[i + 2] = v;
                pixels[i + 3] = 255;
            }
        }
        Shot {
            displays: vec![Captured {
                info: DisplayInfo {
                    x: 0,
                    y: 0,
                    width: 8,
                    height: 6,
                    scale,
                    primary: true,
                },
                pixels,
                stride: pw,
            }],
        }
    }

    #[test]
    fn a_high_dpi_sample_steps_by_the_physical_width() {
        // At 150% the point (3, 3) is the physical pixel (4, 4) of a buffer
        // whose rows are 12 pixels wide, not the 8 points it shows.
        let shot = shot(1.5, |col, _row| col);
        let pixel = shot.pixel(3, 3).expect("a pixel of the display");
        assert_eq!(pixel.r, 4);
    }

    #[test]
    fn the_far_half_of_a_200_percent_display_has_pixels_too() {
        // Bounds drawn with the logical size left every point past the
        // middle of a 200% display without a pixel at all.
        let shot = shot(2.0, |_col, row| row);
        let pixel = shot.pixel(7, 5).expect("the far corner has a pixel too");
        assert_eq!(pixel.r, 10); // physical (14, 10)
    }

    #[test]
    fn a_plain_display_samples_one_to_one() {
        let shot = shot(1.0, |col, row| col + row * 8);
        let pixel = shot.pixel(3, 2).expect("a pixel of the display");
        assert_eq!(pixel.r, 3 + 2 * 8);
    }

    #[test]
    fn a_point_off_every_display_has_no_pixel() {
        let shot = shot(2.0, |col, _row| col);
        assert!(shot.pixel(8, 3).is_none());
        assert!(shot.pixel(-1, 3).is_none());
    }
}
