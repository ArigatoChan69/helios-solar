use helios_engine::{Input, calculate};
use std::time::Instant;
fn main() {
    let input: Input = serde_json::from_str(include_str!("../fixtures/factory.json")).unwrap();
    let mut elapsed: Vec<f64> = (0..101)
        .map(|_| {
            let start = Instant::now();
            let layout = calculate(&input).unwrap();
            assert_eq!(layout.panels.len(), 1000);
            assert_eq!(layout.issues.len(), 0);
            start.elapsed().as_secs_f64() * 1000.
        })
        .collect();
    let first = elapsed.remove(0);
    elapsed.sort_by(f64::total_cmp);
    println!(
        "Native Rust, fixed 1,000, 86 x 46 m, no JSON timing. First {first:.3} ms. Next 100 samples, median {:.3} ms and p95 {:.3} ms.",
        (elapsed[49] + elapsed[50]) / 2.,
        elapsed[94]
    );
}
