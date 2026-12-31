import { getModel } from "../config/llmModel.js";
import { generatePdf } from "../utils/generatePdf.js";
import { uploadToS3 } from "../utils/uploadToS3.js";
import { getFromS3 } from "../utils/getFromS3.js";
import { deductCredits } from "../utils/deductCredits.js";
import { checkAgentLimit } from "../config/agentLimit.js";

export const pdfAgent = async (state) => {
  try {
    await checkAgentLimit(state.userId, "pdf");
    const llm = await getModel("pdf");

    const prompt = `
You are an expert document writer.

Return ONLY valid JSON.
Do not return markdown or explanations.

Use this structure:
{
  "title": "",
  "subtitle": "",
  "sections": [
    {
      "heading": "",
      "points": []
    }
  ]
}

Generate 4-8 sections.
Each section should have 3-6 concise bullet points.

Topic: ${state.prompt}
`;

    const res = await llm.invoke(prompt);

    // Remove JSON markdown fences if the model adds them
    const content = res.content
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const data = JSON.parse(content);
    await deductCredits(state.userId, "pdf");

    // Generate PDF
    const pdfBuffer = await generatePdf(data);

    // Upload PDF to S3
    const filename = `pdf-${Date.now()}.pdf`;

    await uploadToS3(filename, pdfBuffer, "application/pdf");

    // Generate a presigned download URL (10 minutes)
    const downloadUrl = await getFromS3(filename, 10 * 60);

    return {
      ...state,
      aiResponse: `
# PDF Generated Successfully

**${data.title}**

📄 [Download PDF](${downloadUrl})

⏳ Link expires in 10 minutes.
      `,
    };
  } catch (error) {
    console.log(error);
    return {
      ...state,
      aiResponse: error?.data?.message || "Failed to generate pdf",
    };
  }
};
