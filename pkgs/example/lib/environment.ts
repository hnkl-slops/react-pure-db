/** False on hosts without a disk that outlives a request. `next.config.ts` decides it at build time. */
export const hasServerDatabase = process.env.NEXT_PUBLIC_SERVER_DATABASE === "on";
