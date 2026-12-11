import React from "react";
import { Text } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import type { RootStackParamList } from "../navigation/types";

export function OrderDetailScreen() {
  const route = useRoute<RouteProp<RootStackParamList, "OrderDetail">>();
  const { source } = route.params as any;
  return (
    <Text>
      Order {route.params.orderId} from {source}
    </Text>
  );
}
