import { NextResponse } from "next/server";
import { gemini } from "@/lib/gemini";

export async function GET() {
  // This temporary test endpoint must only work locally.
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "Not available" },
      { status: 404 }
    );
  }

  try {
    const response = await gemini.models.generateContent({
      model: "gemini-3.8-flash",
      contents: "Reply with exactly: TRADELAB AI Gemini connection successful!",
    });

    return NextResponse.json({
      success: true,
      message: response.text,
    });
  } catch (error) {
    console.error("Gemini test failed:", error);

    return NextResponse.json(
      { success: false, error: "Gemini API request failed. Check the server terminal." },
      { status: 500 }
    );
  }
}
