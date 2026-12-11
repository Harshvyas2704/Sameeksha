import React from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import type { Product } from "../types";

export function ProductList({ products }: { products: Product[] }) {
  return (
    <FlatList
      data={products}
      keyExtractor={(product) => product.id}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={{ fontSize: 16, fontWeight: "600" }}>
            {item.name}
          </Text>
          <Text style={{ color: "#666666", marginTop: 2 }}>
            In stock
          </Text>
          <Text style={{ color: "#1f6feb", marginTop: 4 }}>
            ${item.price.toFixed(2)}
          </Text>
          <View style={{ alignSelf: "flex-start", backgroundColor: "#ffe08a", padding: 4 }}>
            <Text>New</Text>
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  row: { padding: 12 },
});
