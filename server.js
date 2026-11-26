
import express from "express";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

const API_KEY = process.env.GEMINI_API_KEY;

const TEXT_MODEL = process.env.TEXT_MODEL || "gemini-2.5-flash";
const IMAGE_MODEL = process.env.IMAGE_MODEL || "gemini-3.1-flash-image";
const IMAGE_SIZE = process.env.IMAGE_SIZE || "1K";

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

// SERVER STATUS
app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    status: "online",
    app: "Prompter AI",
    geminiConfigured: Boolean(ai),
    textModel: TEXT_MODEL,
    imageModel: IMAGE_MODEL
  });
});

// GENERATE PROMPT
app.post("/api/prompt", async (req, res) => {
  try {
    if (!ai) {
      return res.status(500).json({
        success: false,
        error: "Gemini API key is not configured."
      });
    }

    const { description } = req.body || {};

    if (typeof description !== "string" || !description.trim()) {
      return res.status(400).json({
        success: false,
        error: "Please enter a description."
      });
    }

    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: `
You are a professional AI image prompt engineer.

Convert the following user description into a detailed,
creative and professional image generation prompt.

Understand Hindi, English and Hinglish.

Include subject, environment, lighting, camera angle,
composition, colors, textures, artistic style and quality.

Return only the final image prompt.

User description:
${description.trim()}
`
    });

    const prompt = response.text?.trim();

    if (!prompt) {
      throw new Error("Empty response from Gemini.");
    }

    return res.json({
      success: true,
      prompt
    });

  } catch (error) {
    console.error("Prompt Error:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "Prompt generation failed."
    });
  }
});

// GENERATE IMAGE
app.post("/api/image", async (req, res) => {
  try {
    if (!ai) {
      return res.status(500).json({
        success: false,
        error: "Gemini API key is not configured."
      });
    }

    const { prompt } = req.body || {};

    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({
        success: false,
        error: "Please provide an image prompt."
      });
    }

    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: prompt.trim(),
      config: {
        responseModalities: ["IMAGE"],
        imageConfig: {
          imageSize: IMAGE_SIZE
        }
      }
    });

    const parts = response.candidates?.[0]?.content?.parts || [];

    const imagePart = parts.find(
      part => part.inlineData?.data
    );

    if (!imagePart) {
      throw new Error("No image returned by Gemini.");
    }

    const mimeType = imagePart.inlineData.mimeType || "image/png";

    const image = `data:${mimeType};base64,${imagePart.inlineData.data}`;

    return res.json({
      success: true,
      image,
      imageUrl: image
    });

  } catch (error) {
    console.error("Image Error:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "Image generation failed."
    });
  }
});

// WEBSITE ROUTE
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api/")) {
    return next();
  }

  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ERROR HANDLER
app.use((err, req, res, next) => {
  console.error("Server Error:", err);

  res.status(500).json({
    success: false,
    error: "Internal server error."
  });
});

// START SERVER
// Render automatically provides PORT.
const PORT = Number(process.env.PORT) || 10000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("================================");
  console.log("Prompter AI Server Started");
  console.log("Port:", PORT);
  console.log("Gemini Configured:", Boolean(ai));
  console.log("Text Model:", TEXT_MODEL);
  console.log("Image Model:", IMAGE_MODEL);
  console.log("================================");
});
