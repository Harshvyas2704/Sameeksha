import React, { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { saveDraft } from "../storage/drafts";

export function NoteEditor({ onClose }: { onClose: () => void }) {
  const [note, setNote] = useState("");

  const onSaveAndClose = async () => {
    saveDraft(note);
    onClose();
  };

  return (
    <View>
      <TextInput value={note} onChangeText={setNote} multiline />
      <Button title="Close" onPress={onClose} />
      <Button title="Save and close" onPress={onSaveAndClose} />
    </View>
  );
}
