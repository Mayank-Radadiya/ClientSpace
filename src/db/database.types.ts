export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * Supabase Auth, Storage and Realtime clients have no PostgREST data surface.
 * Use schema.ts and createDrizzleClient/withRLS for application rows.
 * This intentionally narrow client contract is maintained by hand.
 */
export type Database = {
  public: {
    Tables: Record<never, never>;
    Views: Record<never, never>;
    Functions: Record<never, never>;
  };
};
