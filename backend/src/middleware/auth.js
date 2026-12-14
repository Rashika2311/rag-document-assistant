import jwt from "jsonwebtoken";

// Runs before protected routes. Puts the logged-in user's id on req.userId.
export function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    req.userId = jwt.verify(token, process.env.JWT_SECRET).userId;
    next();
  } catch {
    res.status(401).json({ error: "Please log in" });
  }
}
