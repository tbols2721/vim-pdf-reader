// Verify the same bytes an installer receives, in a clean directory.
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import { names } from "./contents.mjs";
const file = "downloads/vim-pdf-reader.zip",
  zip = readFileSync(file);
assert.equal(
  createHash("sha256").update(zip).digest("hex"),
  readFileSync(file + ".sha256", "utf8").split(" ")[0],
);
const guarded = spawnSync("python3", ["-B", "scripts/changelog.py", "--verify-zip", file], {stdio:"inherit"});
if (guarded.error) throw guarded.error;
assert.equal(guarded.status, 0, "Strict ZIP structure/history check failed");
const folder = mkdtempSync(join(tmpdir(), "vim-pdf-"));
try {
  const files = unzipSync(zip);
  assert.deepEqual(
    Object.keys(files).sort(),
    names,
    "Unexpected or missing files in the install ZIP",
  );
  for (const [name, bytes] of Object.entries(files)) {
    assert.ok(
      /^(?:[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name),
      name,
    );
    assert.ok(Buffer.from(bytes).equals(readFileSync(name)), name);
    const destination = join(folder, name);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, bytes);
  }
  const r = spawnSync(process.execPath, ["--test", "tests/*.test.cjs"], {
    stdio: "inherit",
    env: {
      ...process.env,
      READER_ROOT: folder,
      NODE_PATH: resolve("node_modules"),
    },
  });
  if (r.error) throw r.error;
  process.exitCode = r.status ?? 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}
