import React, { useState } from "react";
import { FlatList, Text, View } from "react-native";
import type { Product } from "../types";

export function CartScreen({ suggestion }: { suggestion: Product }) {
  const [items, setItems] = useState<Product[]>([]);

  return (
    <View>
      <Text>Suggested: {suggestion.name}</Text>
      <FlatList data={items} keyExtractor={(product) => product.id} renderItem={({ item }) => <Text>{item.name}</Text>} />
    </View>
  );
}
