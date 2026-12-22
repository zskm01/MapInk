export function GET() {
  return Response.json({ service: "mapink-web", mode: process.env.NODE_ENV, milestone: "board-1", editor: "B6", glass: "glisse-3", routes: "auto-city-1" });
}
