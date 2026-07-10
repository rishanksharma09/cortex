import { Router } from "express";
import { authController } from "./auth.controller";
import { authenticate } from "../../middleware/authenticate";

const router = Router();

router.get("/github/login", authController.login);
router.get("/github/callback", authController.callback);
router.post("/refresh", authController.refresh);
router.post("/logout", authController.logout);

// Protected route
router.get("/me", authenticate, authController.me);

export default router;
