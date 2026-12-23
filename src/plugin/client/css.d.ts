// esbuild bundles CSS imported for its side effects; this lets TypeScript accept `import "./styles.css"`.
declare module "*.css";
