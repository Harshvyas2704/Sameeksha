import { apiClient } from "../api/client";

const MAPS_API_KEY = "mk_live_4f9a1c7e2b8d6f3a0e5c9b1d7a2f4e8c";

export async function geocode(address: string) {
  const response = await apiClient.get("/geocode", { params: { address, key: MAPS_API_KEY } });
  return response.data;
}
