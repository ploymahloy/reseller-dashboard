export const listingsTabRedirect = (tab: string | null): "/queue" | "/listings" | null => {
  if (tab === "ready_to_list") return "/queue";
  if (tab === "listed") return "/listings";
  return null;
};
