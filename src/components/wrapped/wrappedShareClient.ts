import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

// Narrow migration-local types until the full database snapshot is regenerated.
type ShareDatabase = {
  public: {
    Tables: {
      wrapped_shares: {
        Row: {
          user_id: string;
          poster_path: string | null;
          snapshot: Json;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          poster_path?: string | null;
          snapshot: Json;
          updated_at?: string;
        };
        Update: {
          poster_path?: string | null;
          snapshot?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_wrapped_share: { Args: { p_username: string }; Returns: Json };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
export const wrappedShareDb =
  supabase as unknown as SupabaseClient<ShareDatabase>;
