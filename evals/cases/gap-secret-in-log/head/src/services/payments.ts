import { apiClient } from "../api/client";
import { config } from "../config";

export async function startPayment(amount: number): Promise<string> {
  console.log("startPayment", { amount, key: config.paymentKey });
  const response = await apiClient.post<{ id: string }>(
    "/payments",
    { amount },
    { headers: { "x-payment-key": config.paymentKey } },
  );
  return response.data.id;
}
