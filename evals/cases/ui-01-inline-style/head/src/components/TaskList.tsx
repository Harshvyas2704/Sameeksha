import React from "react";
import { FlatList, Text, View } from "react-native";
import type { Task } from "../types";

export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <FlatList
      data={tasks}
      keyExtractor={(task) => task.id}
      renderItem={({ item }) => (
        <View style={{ padding: 12, backgroundColor: item.done ? "#eeeeee" : "#ffffff" }}>
          <Text>{item.title}</Text>
        </View>
      )}
    />
  );
}
