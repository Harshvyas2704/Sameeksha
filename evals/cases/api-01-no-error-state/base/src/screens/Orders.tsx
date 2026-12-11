import React from "react";
import { FlatList, Text } from "react-native";
import type { Order } from "../types";

export function OrdersScreen({ orders }: { orders: Order[] }) {
  return (
    <FlatList
      data={orders}
      keyExtractor={(order) => order.id}
      renderItem={({ item }) => <Text>{item.title}</Text>}
    />
  );
}
