import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { useAuth } from "./useAuth";

interface ContextTerm {
  id: string;
  term: string;
}

/**
 * The user's own words for Soniox (`context.terms`), newest first. No filter
 * by user: row level security returns only the signed-in account's rows.
 */
export function useContextTerms() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["context-terms", user?.id];

  const { data: terms = [], isLoading, error } = useQuery<ContextTerm[]>({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("context_terms")
        .select("id, term")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Returned, so a mutation stays pending until the list is up to date.
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const addTerm = useMutation({
    mutationFn: async (input: string) => {
      const term = input.trim();
      const isSaved = terms.some(
        (saved) => saved.term.toLowerCase() === term.toLowerCase(),
      );
      if (!term || isSaved) return;
      const { error } = await supabase.from("context_terms").insert({ term });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const removeTerm = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("context_terms")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return {
    terms,
    isLoading,
    error: error ?? addTerm.error ?? removeTerm.error,
    addTerm,
    removeTerm,
  };
}
