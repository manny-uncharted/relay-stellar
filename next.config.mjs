const pages = process.env.NEXT_PUBLIC_PAGES === "yes";
export default {
  ...(pages
    ? {
        output: "export",
        basePath: "/relay-stellar",
        trailingSlash: true,
        distDir: ".next-site",
      }
    : {}),
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
};
