import { userRepository } from "./user.repository";
import { GitHubUserProfile } from "../../utils/github";

export const userService = {
  /**
   * Processes the user login:
   * Finds the user by GitHub ID, or creates the User + Org workspace if they are new.
   */
  findOrCreateUser: async (githubProfile: GitHubUserProfile) => {
    // 1. Check if the user already exists in our system
    const existingUser = await userRepository.findUserByGithubId(githubProfile.id);
    if (existingUser) {
      return existingUser;
    }

    // 2. If new user, find or create their personal Organization workspace
    // (We use their personal profile namespace as their default Organization workspace)
    const org = await userRepository.findOrCreateOrg({
      githubOrgId: githubProfile.id,
      githubOrgName: githubProfile.login,
    });

    // 3. Create the user record and link them to that workspace
    return userRepository.createUser({
      githubId: githubProfile.id,
      githubLogin: githubProfile.login,
      email: githubProfile.email,
      avatarUrl: githubProfile.avatarUrl,
      organizationId: org.id,
    });
  },

  /**
   * Fetches a user's details by their database ID
   */
  getUserById: async (id: string) => {
    return userRepository.findUserById(id);
  },
};
