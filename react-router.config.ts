import { globSync } from "node:fs";
import { basename } from "node:path";
import type { Config } from "@react-router/dev/config";

const blogPaths = globSync("blogs/*.mdx").map(
  (file) => `/blog/${basename(file, ".mdx")}`,
);

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: true,
  prerender: ["/blogs", ...blogPaths],
} satisfies Config;
