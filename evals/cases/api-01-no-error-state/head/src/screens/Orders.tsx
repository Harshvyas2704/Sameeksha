import React, { useEffect, useState } from "react";
import { FlatList, Text } from "react-native";
import { apiClient } from "../api/client";
import type { Order } from "../types";

export function OrdersScreen() {
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    apiClient.get<Order[]>("/orders").then((response) => setOrders(response.data));
  }, []);

  return (
    <FlatList
      data={orders}
      keyExtractor={(order) => order.id}
      renderItem={({ item }) => <Text>{item.title}</Text>}
    />
  );
}
