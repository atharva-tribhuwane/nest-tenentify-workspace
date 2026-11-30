import fs from "node:fs/promises";
import path from "node:path";

const repoRoot = process.cwd();
const srcPkgDir = path.join(repoRoot, "libs", "nest-tenentify");
const distDir = path.join(repoRoot, "dist", "libs", "nest-tenentify");

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    }),
  );
  return files.flat();
}

/**
 * Refuses to publish anything that should not leave the repository.
 *
 * `files` in package.json is an allowlist, but it is a set of globs that is
 * easy to widen by accident, and a leaked spec or an un-ignored `.env` is not
 * something to discover after the fact on a registry that does not allow
 * unpublishing.
 */
const FORBIDDEN = [
  { test: (rel) => rel.endsWith(".ts") && !rel.endsWith(".d.ts"), why: "TypeScript source" },
  { test: (rel) => /\.spec\.|\.test\./.test(rel), why: "test file" },
  { test: (rel) => /(^|[\\/])\.env/.test(rel), why: "environment file" },
  { test: (rel) => /(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(rel), why: "repository internals" },
  { test: (rel) => /\.(pem|key|p12|pfx)$/.test(rel), why: "credential material" },
  { test: (rel) => rel === "tsconfig.lib.json" || rel === "tsconfig.json", why: "build config" },
];

async function assertNothingLeaked() {
  const offenders = [];
  for (const absolute of await walk(distDir)) {
    const rel = path.relative(distDir, absolute);
    for (const rule of FORBIDDEN) {
      if (rule.test(rel)) offenders.push(`${rel} (${rule.why})`);
    }
  }

  if (offenders.length > 0) {
    throw new Error(
      `Refusing to pack: the build output contains files that must not be published:\n  ` +
        offenders.join("\n  "),
    );
  }
}

async function assertEntryPointsResolve() {
  const pkg = JSON.parse(
    await fs.readFile(path.join(distDir, "package.json"), "utf8"),
  );

  const required = [pkg.main, pkg.types].filter(Boolean);
  for (const entry of required) {
    const resolved = path.join(distDir, entry);
    if (!(await fileExists(resolved))) {
      throw new Error(
        `Refusing to pack: package.json points at "${entry}", which the build did not produce.`,
      );
    }
  }
}

async function main() {
  const srcPkgJson = path.join(srcPkgDir, "package.json");
  const srcReadme = path.join(srcPkgDir, "README.md");
  const rootLicense = path.join(repoRoot, "LICENSE");

  if (!(await fileExists(distDir))) {
    throw new Error(`Missing build output folder: ${distDir}. Run build first.`);
  }

  await fs.copyFile(srcPkgJson, path.join(distDir, "package.json"));

  if (await fileExists(srcReadme)) {
    await fs.copyFile(srcReadme, path.join(distDir, "README.md"));
  } else {
    throw new Error(
      "Refusing to pack: libs/nest-tenentify/README.md is missing, and a package " +
        "published without a README loses its documentation on the registry.",
    );
  }

  if (await fileExists(rootLicense)) {
    await fs.copyFile(rootLicense, path.join(distDir, "LICENSE"));
  } else {
    throw new Error("Refusing to pack: LICENSE is missing from the repository root.");
  }

  await assertEntryPointsResolve();
  await assertNothingLeaked();

  console.log(`Packed ${distDir} and verified its contents.`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
