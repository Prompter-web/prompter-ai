
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// CORS CONFIGURATION
const allowedOrigins = [
  "https://prompter-ai.onrender.com",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost"
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error("Origin not allowed by CORS."));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

// API CONFIGURATION
const API_KEY = process.env.GEMINI_API_KEY;

const TEXT_MODEL =
  process.env.TEXT_MODEL || "gemini-2.5-flash";

const IMAGE_MODEL =
  process.env.IMAGE_MODEL || "gemini-3.1-flash-image";

const IMAGE_SIZE =
  process.env.IMAGE_SIZE || "1K";

// CLOUDFLARE CONFIGURATION
const CF_ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID;

const CF_API_TOKEN =
  process.env.CLOUDFLARE_API_TOKEN;

const CF_IMAGE_MODEL =
  "@cf/black-forest-labs/flux-1-schnell";

const ai = API_KEY
  ? new GoogleGenAI({ apiKey: API_KEY })
  : null;


// SERVER STATUS
app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    status: "online",
    app: "Prompter AI",
    geminiConfigured: Boolean(ai),
    cloudflareConfigured: Boolean(
      CF_ACCOUNT_ID && CF_API_TOKEN
    ),
    textModel: TEXT_MODEL,
    imageModel: IMAGE_MODEL,
    cloudflareImageModel: CF_IMAGE_MODEL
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

    if (
      typeof description !== "string" ||
      !description.trim()
    ) {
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
    const { prompt } = req.body || {};

    if (
      typeof prompt !== "string" ||
      !prompt.trim()
    ) {
      return res.status(400).json({
        success: false,
        error: "Please provide an image prompt."
      });
    }

    let geminiError = null;

    // FIRST: GEMINI IMAGE GENERATION
    if (ai) {
      try {
        console.log("Trying Gemini image generation...");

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

        const parts =
          response.candidates?.[0]?.content?.parts || [];

        const imagePart = parts.find(
          part => part.inlineData?.data
        );

        if (imagePart) {
          const mimeType =
            imagePart.inlineData.mimeType || "image/png";

          const image =
            `data:${mimeType};base64,${imagePart.inlineData.data}`;

          console.log("Image generated using Gemini.");

          return res.json({
            success: true,
            image,
            imageUrl: image,
            provider: "Gemini"
          });
        }

        throw new Error("Gemini returned no image.");

      } catch (error) {
        geminiError = error.message;

        console.error(
          "Gemini Image Error:",
          error.message
        );
      }
    }

    // SECOND: CLOUDFLARE FLUX FALLBACK
    if (CF_ACCOUNT_ID && CF_API_TOKEN) {
      try {
        console.log("Trying Cloudflare FLUX...");

        const url =
          `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${CF_IMAGE_MODEL}`;

        const cfResponse = await fetch(url, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${CF_API_TOKEN}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            prompt: prompt.trim().slice(0, 2048),
            steps: 4
          })
        });

        const cfData = await cfResponse.json();

        if (!cfResponse.ok || !cfData.success) {
          const messages =
            cfData.errors?.map(e => e.message).join(", ");

          throw new Error(
            messages || "Cloudflare image generation failed."
          );
        }

        const imageData = cfData.result?.image;

        if (!imageData) {
          throw new Error(
            "Cloudflare returned no image."
          );
        }

        const image =
          `data:image/jpeg;base64,${imageData}`;

        console.log("Image generated using Cloudflare FLUX.");

        return res.json({
          success: true,
          image,
          imageUrl: image,
          provider: "Cloudflare FLUX"
        });

      } catch (error) {
        console.error(
          "Cloudflare Image Error:",
          error.message
        );

        return res.status(502).json({
          success: false,
          error: "Both image providers failed.",
          details: {
            gemini: geminiError,
            cloudflare: error.message
          }
        });
      }
    }

    return res.status(503).json({
      success: false,
      error: "No working image provider is configured.",
      details: {
        gemini: geminiError,
        cloudflare: "Cloudflare credentials are missing."
      }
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
  if (
    req.method !== "GET" ||
    req.path.startsWith("/api/")
  ) {
    return next();
  }

  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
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
const PORT = Number(process.env.PORT) || 10000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("================================");
  console.log("Prompter AI Server Started");
  console.log("Port:", PORT);
  console.log("Gemini Configured:", Boolean(ai));
  console.log("Cloudflare Configured:", Boolean(
    CF_ACCOUNT_ID && CF_API_TOKEN
  ));
  console.log("Text Model:", TEXT_MODEL);
  console.log("Image Model:", IMAGE_MODEL);
  console.log("Cloudflare Model:", CF_IMAGE_MODEL);
  console.log("================================");
});
