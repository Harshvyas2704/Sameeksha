import { apiClient } from "../api/client";

export async function geocode(address: string) {
  const response = await apiClient.get("/geocode", { params: { address } });
  return response.data;
}
