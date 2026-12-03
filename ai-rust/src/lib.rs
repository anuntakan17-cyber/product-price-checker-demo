use wasm_bindgen::prelude::*;

/// Calculates cosine similarity between one normalized query embedding and
/// a flat sequence of candidate embeddings. Each candidate has query.len()
/// values. Invalid shapes return an empty score list instead of panicking.
#[wasm_bindgen]
pub fn batch_cosine(query: &[f32], candidates: &[f32]) -> Vec<f32> {
    let dimension = query.len();
    if dimension == 0 || candidates.len() % dimension != 0 {
        return Vec::new();
    }

    let query_norm = query.iter().map(|x| x * x).sum::<f32>().sqrt();
    if query_norm == 0.0 {
        return vec![-1.0; candidates.len() / dimension];
    }

    candidates
        .chunks_exact(dimension)
        .map(|candidate| {
            let dot = query
                .iter()
                .zip(candidate.iter())
                .map(|(a, b)| a * b)
                .sum::<f32>();
            let candidate_norm = candidate.iter().map(|x| x * x).sum::<f32>().sqrt();
            if candidate_norm == 0.0 {
                -1.0
            } else {
                dot / (query_norm * candidate_norm)
            }
        })
        .collect()
}