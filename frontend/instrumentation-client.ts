import { z } from "zod";

// Runs before any page code. Zod would otherwise try out `eval`, which our Content-Security-Policy blocks and browsers then report.
z.config({ jitless: true });
