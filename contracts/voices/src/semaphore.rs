//! Checks a Semaphore v4 proof (Groth16 over BN254) with Stellar's BN254 host functions.
//!
//! The key in `vk.rs` comes from Semaphore's public trusted-setup ceremony for depth 12. It is
//! compiled in, so nobody can replace it after deployment.

use soroban_sdk::{
    contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    vec, BytesN, Env, Vec, U256,
};

use crate::vk;

/// Order of the BN254 scalar field, big-endian.
const FIELD_ORDER: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d, 0x28,
    0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

/// Points in Soroban's uncompressed encoding: G1 is `x‖y`, G2 is `x1‖x0‖y1‖y0`.
#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub a: BytesN<64>,
    pub b: BytesN<128>,
    pub c: BytesN<64>,
}

/// The host reduces larger values silently, which would give one proof several valid encodings.
pub fn is_field_element(v: &BytesN<32>) -> bool {
    v.to_array() < FIELD_ORDER
}

pub fn to_bytes(v: &U256) -> BytesN<32> {
    v.to_be_bytes().try_into().unwrap()
}

/// How Semaphore turns a 32-byte message or scope into a field element: keccak256, shifted right 8 bits.
fn field_hash(env: &Env, v: &BytesN<32>) -> BytesN<32> {
    let h = env.crypto().keccak256(&v.clone().into()).to_array();
    let mut o = [0u8; 32];
    o[1..].copy_from_slice(&h[..31]);
    BytesN::from_array(env, &o)
}

/// True if the prover knows the secret of a member under `root`, and made this proof for exactly
/// this `message` and `scope`. The nullifier is the same every time one member uses one scope.
pub fn verify(
    env: &Env,
    root: &BytesN<32>,
    nullifier: &BytesN<32>,
    message: &BytesN<32>,
    scope: &BytesN<32>,
    proof: &Proof,
) -> bool {
    if !is_field_element(root) || !is_field_element(nullifier) {
        return false;
    }
    let bn = env.crypto().bn254();
    let g1 = |b: &[u8; 64]| Bn254G1Affine::from_bytes(BytesN::from_array(env, b));
    let g2 = |b: &[u8; 128]| Bn254G2Affine::from_bytes(BytesN::from_array(env, b));

    let mut inputs = g1(&vk::IC[0]);
    let signals = [root.clone(), nullifier.clone(), field_hash(env, message), field_hash(env, scope)];
    for (signal, point) in signals.into_iter().zip(vk::IC[1..].iter()) {
        inputs = bn.g1_add(&inputs, &bn.g1_mul(&g1(point), &Bn254Fr::from_bytes(signal)));
    }

    // e(-A, B) · e(alpha, beta) · e(inputs, gamma) · e(C, delta) = 1
    let left: Vec<Bn254G1Affine> = vec![
        env,
        -Bn254G1Affine::from_bytes(proof.a.clone()),
        g1(&vk::ALPHA),
        inputs,
        Bn254G1Affine::from_bytes(proof.c.clone()),
    ];
    let right =
        vec![env, Bn254G2Affine::from_bytes(proof.b.clone()), g2(&vk::BETA), g2(&vk::GAMMA), g2(&vk::DELTA)];
    bn.pairing_check(left, right)
}

/// A 32-byte value holding two small numbers, used as the proven message.
pub fn small_message(env: &Env, high: u8, low: u8) -> BytesN<32> {
    let mut m = [0u8; 32];
    m[30] = high;
    m[31] = low;
    BytesN::from_array(env, &m)
}
