# Contributing to The Karyakram Manager

Thank you for your interest in contributing to The Karyakram Manager! We welcome contributions from the community and appreciate your help in making this project better.

## Code of Conduct

Please note that this project is released with a [Contributor Code of Conduct](CODE_OF_CONDUCT.md). By participating in this project, you agree to abide by its terms.

## How to Contribute

### Reporting Bugs

If you find a bug, please create an issue on GitHub with:
- A clear and descriptive title
- A detailed description of the bug
- Steps to reproduce the issue
- Expected behavior
- Actual behavior
- Screenshots (if applicable)
- Your environment (OS, browser, Node version, etc.)

### Suggesting Enhancements

We love hearing about new ideas! To suggest an enhancement:
- Use a clear and descriptive title
- Provide a detailed description of the suggested enhancement
- Explain why this enhancement would be useful
- List some examples of how it would work

### Pull Requests

We actively welcome pull requests! Here's how to get started:

1. **Fork the repository** and create your branch from `main`
   ```bash
   git clone https://github.com/YOUR_USERNAME/The-Karyakram-Manager.git
   cd The-Karyakram-Manager
   git checkout -b feature/your-feature-name
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Make your changes**
   - Follow the code style guidelines below
   - Write clear, meaningful commit messages
   - Add or update tests as needed
   - Update documentation if you're changing functionality

4. **Run tests and linting**
   ```bash
   npm run test
   npm run lint
   ```

5. **Commit and push your changes**
   ```bash
   git add .
   git commit -m "Brief description of changes"
   git push origin feature/your-feature-name
   ```

6. **Submit a pull request**
   - Provide a clear description of the changes
   - Reference any related issues (e.g., "Fixes #123")
   - Ensure all tests pass and there are no linting errors
   - Be open to feedback and code review

## Development Setup

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn

### Installation
```bash
git clone https://github.com/RaSiKa610/The-Karyakram-Manager.git
cd The-Karyakram-Manager
npm install
```

### Running the Project
```bash
npm start
```

### Building for Production
```bash
npm run build
```

## Code Style Guidelines

Since this project is primarily written in **TypeScript** (91.6%), **CSS** (7.5%), please follow these guidelines:

### TypeScript
- Use **TypeScript** for all JavaScript code
- Use camelCase for variable and function names
- Use PascalCase for class and interface names
- Add type annotations where necessary
- Keep functions small and focused on a single responsibility
- Use meaningful variable and function names
- Add comments for complex logic

### CSS
- Use meaningful class names (BEM methodology preferred)
- Keep selectors specific but not overly nested
- Use consistent spacing and indentation
- Organize styles logically
- Avoid inline styles

### General
- Use 2 spaces for indentation
- Remove trailing whitespace
- Maximum line length: 100 characters
- Use semicolons consistently
- Use single quotes for strings in JavaScript/TypeScript

## Commit Message Guidelines

Write clear, descriptive commit messages:
- Use the imperative mood ("add feature" not "added feature")
- Limit the subject line to 50 characters
- Capitalize the subject line
- Reference issues and pull requests liberally after the first line
- Example:
  ```
  Add user authentication feature
  
  - Implement login functionality
  - Add password validation
  - Closes #42
  ```

## Testing

- Write tests for new features
- Ensure all tests pass before submitting a pull request
- Aim for good test coverage
- Tests should be clear and test one thing at a time

Run tests with:
```bash
npm run test
```

## Documentation

- Update the README.md if you're adding new features
- Add JSDoc comments to functions
- Keep documentation up-to-date with code changes
- Use clear language and provide examples when helpful

## Questions?

Feel free to:
- Open an issue for questions
- Join our community discussions
- Reach out to the maintainers

## Recognition

Contributors will be recognized in:
- The project's README
- Release notes
- GitHub's contributor list

Thank you for contributing to The Karyakram Manager! 🎉
