import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getModel } from "../config/llmModel.js";
import fs from "fs/promises";
import { deductCredits } from "../utils/deductCredits.js";
import { checkAgentLimit } from "../config/agentLimit.js";

export const imageAnalyzer = async (state) => {
  try {
    await checkAgentLimit(state.userId, "vision");
    const llm = await getModel("imageAnalyzer");

    if (!state.file?.path) {
      throw new Error("Uploaded image path is missing");
    }

    if (!state.file.mimetype?.startsWith("image/")) {
      throw new Error("Uploaded file is not a supported image");
    }

    const imageBuffer = await fs.readFile(state.file.path);
    const base64image = imageBuffer.toString("base64");

    const messages = [
      new SystemMessage(`
                You are CortexAI image analyzer Agent.
                
                Rules:
                
                - Analyze only the uploaded image.
                - Answer the user's question accurately.
                - If text exists in the image extract it.
                - If charts or tables exist, explain them.
                - Id something is unclear, say so.
                - Use Markdown when helpful.
                - Do not hallucinate.`),
      new HumanMessage({
        content: [
          {
            type: "text",
            text: state.prompt || "analyze the image",
          },
          {
            type: "image_url",
            image_url: `data:${state.file.mimetype};base64,${base64image}`,
          },
        ],
      }),
    ];

    const response = await llm.invoke(messages);
    const aiResponse =
      typeof response.content === "string"
        ? response.content
        : Array.isArray(response.content)
          ? response.content
              .filter(
                (part) =>
                  part?.type === "text" && typeof part.text === "string",
              )
              .map((part) => part.text)
              .join("\n")
          : "";

    if (!aiResponse.trim()) {
      throw new Error("Image analyzer returned an empty response");
    }

    try {
      await deductCredits(state.userId, "vision");
    } catch (creditError) {
      console.error("Failed to deduct vision credits:", creditError);
    }

    return {
      ...state,
      aiResponse,
    };
  } catch (error) {
    console.log(error);
    return {
      ...state,
      aiResponse: error?.data?.message || "Failed to generate image",
    };
  } finally {
    if (state.file?.path) {
      try {
        await fs.unlink(state.file.path);
      } catch (error) {
        if (error.code !== "ENOENT") {
          console.error("Failed to remove uploaded image:", error);
        }
      }
    }
  }
};
