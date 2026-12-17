// Build from repository root with rustup target add wasm32-unknown-unknown
// rustc --edition 2021 --target wasm32-unknown-unknown --crate-type cdylib -O -C panic=abort -C strip=symbols -C link-arg=-zstack-size=16384 ai/targets.rs -o ai/targets.wasm
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const LIMIT: usize = 256;
// Single-threaded. JS writes [x, z, team] between calls, zero team means dead.
static mut ROWS: [[f64; 3]; LIMIT] = [[0.0; 3]; LIMIT];

#[no_mangle]
pub fn buffer() -> *mut [f64; 3] {
    core::ptr::addr_of_mut!(ROWS).cast()
}

#[no_mangle]
pub fn capacity() -> usize {
    LIMIT
}

#[no_mangle]
pub fn nearest(count: usize, x: f64, z: f64, team: f64) -> i32 {
    if count > LIMIT {
        return -1;
    }
    let mut best = -1;
    let mut distance = 20.0 * 20.0;
    for i in 0..count {
        // count is bounded and this function never calls back into JS.
        let [cx, cz, side] = unsafe { ROWS[i] };
        if side == 0.0 || side == team {
            continue;
        }
        let d = (cx - x) * (cx - x) + (cz - z) * (cz - z);
        if d < distance {
            best = i as i32;
            distance = d;
        }
    }
    best
}
