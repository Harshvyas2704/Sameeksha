import React, { useState } from "react";
import { Button, FlatList, Text, View } from "react-native";
import type { Product } from "../types";

export function CartScreen({ suggestion }: { suggestion: Product }) {
  const [items, setItems] = useState<Product[]>([]);

  const addSuggestion = () => {
    items.push(suggestion);
    setItems(items);
  };

  return (
    <View>
      <Text>Suggested: {suggestion.name}</Text>
      <Button title="Add to cart" onPress={addSuggestion} />
      <FlatList data={items} keyExtractor={(product) => product.id} renderItem={({ item }) => <Text>{item.name}</Text>} />
    </View>
  );
}
