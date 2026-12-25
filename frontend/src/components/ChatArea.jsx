import { useEffect, useRef } from "react";
import Nav from "./Nav";
import MessageList from "./MessageList";
import ChatInput from "./chatInput";
import { useDispatch, useSelector } from "react-redux";
import getMessages from "../features/getMessages";
import { mergeMessages, setArtifacts } from "../redux/messageSlice";

function ChatArea() {
  const { selectedConversation } = useSelector((state) => state.conversation);
  const selectedConversationId = selectedConversation?._id;
  const selectedConversationTitle = selectedConversation?.title;
  const dispatch = useDispatch();
  const handledConversationId = useRef(null);

  useEffect(() => {
    if (
      !selectedConversationId ||
      handledConversationId.current === selectedConversationId
    ) {
      return;
    }

    handledConversationId.current = selectedConversationId;
    if (selectedConversationTitle === "New Chat") return;

    const getMessage = async () => {
      try {
        const data = await getMessages(selectedConversationId);
        console.log(data);

        if (!Array.isArray(data)) {
          throw new Error("getMessages did not return an array");
        }

        dispatch(
          mergeMessages({
            conversationId: selectedConversationId,
            messages: data,
          }),
        );

        const latestArtifactMessage = [...data]
          .reverse()
          .find(
            (msg) => Array.isArray(msg.artifacts) && msg.artifacts.length > 0,
          );

        dispatch(
          setArtifacts({
            conversationId: selectedConversationId,
            artifacts: latestArtifactMessage?.artifacts ?? [],
          }),
        );
      } catch (error) {
        console.error("Failed to load messages:", error);
        handledConversationId.current = null; // allow a retry
      }
    };

    getMessage();
  }, [selectedConversationId, selectedConversationTitle, dispatch]);

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <Nav />
      <MessageList />
      <ChatInput />
    </div>
  );
}

export default ChatArea;