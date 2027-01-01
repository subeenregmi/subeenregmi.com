import { basename } from "node:path";
import type { Config } from "@react-router/dev/config";
import { publishedPosts } from "./publishedPosts.ts";

const blogPaths = publishedPosts().map(
  (file) => `/blog/${basename(file, ".mdx")}`,
);

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: true,
  prerender: ["/blogs", ...blogPaths],
  routeDiscovery: {
    mode: process.env.NODE_ENV === "development" ? "initial" : "lazy",
  },
} satisfies Config;
