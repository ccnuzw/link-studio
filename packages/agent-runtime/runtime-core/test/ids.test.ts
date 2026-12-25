import assert from "node:assert/strict";
import { createCipheriv, createHash } from "node:crypto";
import test from "node:test";
import { createIdCodec } from "../src/ids.ts";

function encodeLegacy(key: string, id: bigint): string {
  const aesKey = createHash("sha256")
    .update(`video-canvas/idcodec/${key}`)
    .digest()
    .subarray(0, 16);
  const plain = Buffer.alloc(16);
  plain.writeBigUInt64BE(id, 0);
  Buffer.from("vcanvas!", "latin1").copy(plain, 8);
  const cipher = createCipheriv("aes-128-ecb", aesKey, null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(plain), cipher.final()]).toString("hex");
}

test("idcodec decodes persisted legacy Agent IDs while continuing to emit current IDs", () => {
  const codec = createIdCodec("test-key");
  const id = 9_223_372_036_854_775_001n;
  const legacy = encodeLegacy("test-key", id);
  const current = codec.encode(id);

  assert.notEqual(current, legacy);
  assert.equal(codec.decodeDecimal(legacy), id.toString());
  assert.equal(codec.decodeDecimal(current), id.toString());
  assert.equal(codec.encodeDecimal(id.toString()), current);
});
