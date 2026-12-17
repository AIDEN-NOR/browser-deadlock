use std::cell::RefCell;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

#[derive(Default)]
struct Kernel {
    grid: Vec<u8>,
    path: Vec<u32>,
    cost: Vec<u32>,
    parent: Vec<u32>,
    open: BinaryHeap<Reverse<(u64, u32)>>,
}

impl Kernel {
    fn search(&mut self, w: u32, h: u32, start: u32, target: u32) -> u32 {
        let Some(n) = w.checked_mul(h) else { return 0 };
        if n as usize != self.grid.len() || start >= n || target >= n || self.grid[start as usize] != 0 {
            return 0;
        }
        let delta = |id: u32| (
            (id % w).abs_diff(target % w) as u64,
            (id / w).abs_diff(target / w) as u64,
        );
        let heuristic = |id| { let (x, y) = delta(id); x + y };
        self.cost.fill(u32::MAX);
        self.cost[start as usize] = 0;
        self.open.clear();
        self.open.push(Reverse((heuristic(start), start)));
        let mut best = (u64::MAX, u32::MAX, start);
        while let Some(Reverse((f, id))) = self.open.pop() {
            let g = self.cost[id as usize];
            if f != g as u64 + heuristic(id) { continue; }
            let (dx, dy) = delta(id);
            best = best.min((dx * dx + dy * dy, g, id));
            if id == target { break; }
            let mut visit = |next: u32| {
                let i = next as usize;
                if self.grid[i] == 0 && g + 1 < self.cost[i] {
                    self.cost[i] = g + 1;
                    self.parent[i] = id;
                    self.open.push(Reverse((g as u64 + 1 + heuristic(next), next)));
                }
            };
            if id % w > 0 { visit(id - 1); }
            if id % w < w - 1 { visit(id + 1); }
            if id >= w { visit(id - w); }
            if id < n - w { visit(id + w); }
        }
        let (_, g, mut id) = best;
        for i in (0..=g as usize).rev() {
            self.path[i] = id;
            if i != 0 { id = self.parent[id as usize]; }
        }
        g + 1
    }
}

thread_local! { static STATE: RefCell<Kernel> = RefCell::default(); }

#[no_mangle]
pub extern "C" fn setup(n: usize) {
    STATE.with_borrow_mut(|s| {
        s.grid.resize(n, 0);
        s.grid.fill(0);
        s.path.resize(n, 0);
        s.cost.resize(n, 0);
        s.parent.resize(n, 0);
    });
}

#[no_mangle]
pub extern "C" fn grid_ptr() -> *mut u8 {
    STATE.with_borrow_mut(|s| s.grid.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn path_ptr() -> *const u32 {
    STATE.with_borrow(|s| s.path.as_ptr())
}

#[no_mangle]
pub extern "C" fn search(w: u32, h: u32, start: u32, target: u32) -> u32 {
    STATE.with_borrow_mut(|s| s.search(w, h, start, target))
}
