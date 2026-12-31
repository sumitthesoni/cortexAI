import { checkAgentLimit } from "../config/agentLimit.js";
import { getModel } from "../config/llmModel.js";
import { deductCredits } from "../utils/deductCredits.js";

const getTextContent = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  return "";
};

const parseFilesResponse = (content) => {
  const raw = getTextContent(content).trim();

  console.log("Raw response length:", raw.length);
  console.log("Raw response preview:", raw.slice(0, 2000));

  // Remove Markdown code fences
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const data = JSON.parse(cleaned);

    if (!Array.isArray(data.files)) {
      throw new Error("Missing files array");
    }

    return data;
  } catch (firstError) {
    console.error("Direct JSON parsing failed:", firstError.message);

    // Try extracting JSON object from surrounding text
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");

    if (start === -1 || end <= start) {
      throw new Error("No complete JSON object found.");
    }

    const extracted = cleaned.slice(start, end + 1);
    const data = JSON.parse(extracted);

    if (!Array.isArray(data.files)) {
      throw new Error("Missing files array");
    }

    return data;
  }
};

export const codingAgent = async (state) => {
  try {
    await checkAgentLimit(state.userId, "coding");
    const intentLlm = await getModel("intent");
    const llm = await getModel("coding");

    // STEP 1: Classify user intent
    const intentRes = await intentLlm.invoke(`
    You are an intent classifier.

    Return ONLY one of these values:
    CODE_GENERATION
    CODE_REVIEW
    CODE_EXPLANATION
    DEBUGGING
    OPTIMIZATION
    DOCUMENTATION

    User Request:
    ${state.prompt}
  `);

    const intent = getTextContent(intentRes.content).trim();

    console.log("Detected Intent:", intent);

    // STEP 2: Code Generation
    if (intent === "CODE_GENERATION") {
      const prompt = `
You are CortexAI Coding Agent.

Generate the requested project.

Default stack:
- HTML
- CSS
- JavaScript

Use React / Next.js / Vue ONLY if explicitly requested.

Rules:
- Responsive
- Modern UI
- CSS Variables
- Flexbox/Grid
- Smooth Scroll
- Hover Effects
- Beautiful spacing
- Single page unless user asks otherwise.

Return ONLY valid JSON.

Required JSON structure:

{
  "files": [
    {
      "name": "index.html",
      "content": "HTML CODE HERE"
    },
    {
      "name": "style.css",
      "content": "CSS CODE HERE"
    },
    {
      "name": "script.js",
      "content": "JAVASCRIPT CODE HERE"
    }
  ]
}

No markdown.
No explanation.
No extra text.

User Request:
${state.prompt}
`;

      // IMPORTANT: Use coding LLM, not intent LLM
      let res = await llm.invoke(prompt);
      let data;

      try {
        data = parseFilesResponse(res.content);
      } catch (parseError) {
        console.warn(
          "Generated project was not valid JSON; requesting one correction.",
        );
        res = await llm.invoke(
          `Convert the following response into valid JSON matching this exact schema: {"files":[{"name":"filename","content":"file contents"}]}. Preserve all file contents. Escape newlines and quotes inside JSON strings. Return only the JSON object, without markdown or explanation.\n\nResponse to correct:\n${getTextContent(res.content)}`,
        );
        try {
          data = parseFilesResponse(res.content);
        } catch (error) {
          throw new Error(
            "Could not parse the generated project after one correction attempt. Please try again.",
            {
              cause: error || parseError,
            },
          );
        }
      }
      await deductCredits(state.userId, "coding");
      return {
        ...state,
        aiResponse: "Code Generated Successfully",
        artifacts: [
          {
            id: Date.now(),
            type: "Project",
            files: data.files,
            title: state.prompt,
          },
        ],
      };
    }
    // STEP 3: Other coding intents
    const res = await llm.invoke(`
    The user's intent is: ${intent}

    Return Markdown only.
    Never generate project files.

    Use appropriate headings:
    # Overview
    ## Explanation
    ## Problems
    ## Improvements
    ## Best Practices
    ## Optimized Code (if needed)

    User Request:
    ${state.prompt}
  `);
    await deductCredits(state.userId, "coding");
    return {
      ...state,
      aiResponse: res.content,
      artifacts: [],
    };
  } catch (error) {
    console.log(error);
    return {
      ...state,
      aiResponse: error?.data?.message || "Failed to generate code",
    };
  }
};
