declare module '*.sql' { const text: string; export default text; }
declare module '*/build/data.json' { export const designs: unknown[]; export const categories: unknown[]; export const csp: string; }
