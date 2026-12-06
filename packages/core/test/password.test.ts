import { describe, expect, it } from "vitest";
import { authErrorKind, passwordProblem } from "../src/index.ts";

describe("password checks", () => {
  it("needs at least 8 characters and no spaces at the ends", () => {
    expect(passwordProblem("kort")).toBe("short");
    expect(passwordProblem("1234567")).toBe("short");
    expect(passwordProblem(" lösenord1")).toBe("spaces");
    expect(passwordProblem("lösenord1 ")).toBe("spaces");
    expect(passwordProblem("mitt lösen ord")).toBeNull();
    expect(passwordProblem("12345678")).toBeNull();
  });
});

describe("auth error messages", () => {
  it("maps Supabase errors to what the user is told", () => {
    expect(authErrorKind({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe("wrongLogin");
    expect(authErrorKind({ message: "Invalid login credentials" })).toBe("wrongLogin");
    expect(authErrorKind({ code: "email_exists", message: "x" })).toBe("taken");
    expect(authErrorKind({ message: "A user with this email address has already been registered" })).toBe("taken");
    expect(authErrorKind({ code: "weak_password", message: "Password is known to be weak" })).toBe("weak");
    expect(authErrorKind({ message: "Password should be at least 6 characters." })).toBe("weak");
    expect(authErrorKind({ code: "same_password", message: "New password should be different from the old password." })).toBe("samePassword");
    expect(authErrorKind({ code: "otp_expired", message: "Token has expired or is invalid" })).toBe("badCode");
    expect(authErrorKind({ message: "For security purposes, you can only request this after 42 seconds." })).toBe("wait");
    expect(authErrorKind("Network request failed")).toBe("failed");
    expect(authErrorKind(null)).toBe("failed");
  });
});
