import React, { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { apiClient } from "../api/client";
import type { RootStackParamList } from "../navigation/types";
import type { Review } from "../types";

type ReviewsRoute = RouteProp<RootStackParamList, "Reviews">;

export function ReviewsScreen() {
  const { productId } = useRoute<ReviewsRoute>().params;
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await apiClient.get<Review[]>(`/products/${productId}/reviews`);
        if (active) setReviews(response.data);
      } catch {
        if (active) setFailed(true);
      }
    };
    load().catch(() => setFailed(true));
    return () => {
      active = false;
    };
  }, [productId]);

  if (failed) return <Text style={styles.message}>Could not load reviews.</Text>;
  if (reviews === null) return <ActivityIndicator style={styles.spinner} />;
  if (reviews.length === 0) return <Text style={styles.message}>No reviews yet.</Text>;

  return (
    <FlatList
      data={reviews}
      keyExtractor={(review) => review.id}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={styles.author}>{item.author}</Text>
          <Text>{item.body}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  author: { fontWeight: "600", marginBottom: 4 },
  message: { padding: 24, textAlign: "center" },
  row: { borderBottomWidth: 1, borderColor: "#e5e5e5", padding: 12 },
  spinner: { marginTop: 24 },
});
