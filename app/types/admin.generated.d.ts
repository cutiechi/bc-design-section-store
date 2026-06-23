/* eslint-disable eslint-comments/disable-enable-pair */
/* eslint-disable eslint-comments/no-unlimited-disable */
/* eslint-disable */
import type * as AdminTypes from './admin.types.d.ts';

export type ListThemesQueryVariables = AdminTypes.Exact<{ [key: string]: never; }>;


export type ListThemesQuery = { themes?: AdminTypes.Maybe<{ nodes: Array<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name' | 'role'>> }> };

export type ThemeDuplicateMutationVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
  name?: AdminTypes.InputMaybe<AdminTypes.Scalars['String']['input']>;
}>;


export type ThemeDuplicateMutation = { themeDuplicate?: AdminTypes.Maybe<{ newTheme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name' | 'role' | 'processing' | 'processingFailed'>>, userErrors: Array<Pick<AdminTypes.ThemeDuplicateUserError, 'field' | 'message'>> }> };

export type PollThemeForCreateQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type PollThemeForCreateQuery = { theme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'processing' | 'processingFailed'>> };

export type ThemeFilesUpsertMutationVariables = AdminTypes.Exact<{
  files: Array<AdminTypes.OnlineStoreThemeFilesUpsertFileInput> | AdminTypes.OnlineStoreThemeFilesUpsertFileInput;
  themeId: AdminTypes.Scalars['ID']['input'];
}>;


export type ThemeFilesUpsertMutation = { themeFilesUpsert?: AdminTypes.Maybe<{ job?: AdminTypes.Maybe<Pick<AdminTypes.Job, 'id'>>, upsertedThemeFiles?: AdminTypes.Maybe<Array<Pick<AdminTypes.OnlineStoreThemeFileOperationResult, 'filename'>>>, userErrors: Array<Pick<AdminTypes.OnlineStoreThemeFilesUserErrors, 'field' | 'message'>> }> };

export type GetThemeForUpsertQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type GetThemeForUpsertQuery = { theme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name'>> };

export type JobQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type JobQuery = { job?: AdminTypes.Maybe<Pick<AdminTypes.Job, 'id' | 'done'>> };

export type GetThemeAfterJobQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type GetThemeAfterJobQuery = { theme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name'>> };

export type ThemeDeleteMutationVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type ThemeDeleteMutation = { themeDelete?: AdminTypes.Maybe<(
    Pick<AdminTypes.ThemeDeletePayload, 'deletedThemeId'>
    & { userErrors: Array<Pick<AdminTypes.ThemeDeleteUserError, 'field' | 'message'>> }
  )> };

export type GetThemeForJobQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type GetThemeForJobQuery = { theme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name'>> };

export type GetThemeStatusQueryVariables = AdminTypes.Exact<{
  id: AdminTypes.Scalars['ID']['input'];
}>;


export type GetThemeStatusQuery = { theme?: AdminTypes.Maybe<Pick<AdminTypes.OnlineStoreTheme, 'id' | 'name' | 'role' | 'processing' | 'processingFailed'>> };

interface GeneratedQueryTypes {
  "#graphql\n    query ListThemes {\n      themes(first: 21) {\n        nodes {\n          id\n          name\n          role\n        }\n      }\n    }": {return: ListThemesQuery, variables: ListThemesQueryVariables},
  "#graphql\n        query PollThemeForCreate($id: ID!) {\n          theme(id: $id) {\n            processing\n            processingFailed\n          }\n        }": {return: PollThemeForCreateQuery, variables: PollThemeForCreateQueryVariables},
  "#graphql\n        query GetThemeForUpsert($id: ID!) {\n          theme(id: $id) {\n            id\n            name\n          }\n        }": {return: GetThemeForUpsertQuery, variables: GetThemeForUpsertQueryVariables},
  "#graphql\n      query job($id: ID!) {\n        job(id: $id) {\n          id\n          done\n        }\n      }": {return: JobQuery, variables: JobQueryVariables},
  "#graphql\n        query GetThemeAfterJob($id: ID!) {\n          theme(id: $id) {\n            id\n            name\n          }\n        }": {return: GetThemeAfterJobQuery, variables: GetThemeAfterJobQueryVariables},
  "#graphql\n    query job($id: ID!) {\n      job(id: $id) {\n        id\n        done\n      }\n    }": {return: JobQuery, variables: JobQueryVariables},
  "#graphql\n    query GetThemeForJob($id: ID!) {\n      theme(id: $id) {\n        id\n        name\n      }\n    }": {return: GetThemeForJobQuery, variables: GetThemeForJobQueryVariables},
  "#graphql\n    query GetThemeStatus($id: ID!) {\n      theme(id: $id) {\n        id\n        name\n        role\n        processing\n        processingFailed\n      }\n    }": {return: GetThemeStatusQuery, variables: GetThemeStatusQueryVariables},
}

interface GeneratedMutationTypes {
  "#graphql\n    mutation themeDuplicate($id: ID!, $name: String) {\n      themeDuplicate(id: $id, name: $name) {\n        newTheme {\n          id\n          name\n          role\n          processing\n          processingFailed\n        }\n        userErrors {\n          field\n          message\n        }\n      }\n    }": {return: ThemeDuplicateMutation, variables: ThemeDuplicateMutationVariables},
  "#graphql\n    mutation themeFilesUpsert($files: [OnlineStoreThemeFilesUpsertFileInput!]!, $themeId: ID!) {\n      themeFilesUpsert(files: $files, themeId: $themeId) {\n        job {\n          id\n        }\n        upsertedThemeFiles {\n          filename\n        }\n        userErrors {\n          field\n          message\n        }\n      }\n    }": {return: ThemeFilesUpsertMutation, variables: ThemeFilesUpsertMutationVariables},
  "#graphql\n      mutation themeDelete($id: ID!) {\n        themeDelete(id: $id) {\n          deletedThemeId\n          userErrors {\n            field\n            message\n          }\n        }\n      }": {return: ThemeDeleteMutation, variables: ThemeDeleteMutationVariables},
}
declare module '@shopify/admin-api-client' {
  type InputMaybe<T> = AdminTypes.InputMaybe<T>;
  interface AdminQueries extends GeneratedQueryTypes {}
  interface AdminMutations extends GeneratedMutationTypes {}
}
