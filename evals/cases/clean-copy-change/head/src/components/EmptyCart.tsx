import React from "react";
import { Button, StyleSheet, Text, View } from "react-native";

export function EmptyCart({ onBrowse }: { onBrowse: () => void }) {
  return (
    <View style={styles.container}>
      <Text style={styles.message}>Your cart is empty. Browse products to add some.</Text>
      <Button title="Browse products" onPress={onBrowse} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", padding: 24 },
  message: { fontSize: 16, marginBottom: 12 },
});
