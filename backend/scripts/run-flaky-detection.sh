#!/bin/bash

##
# Flaky Test Detection Runner
# 
# Usage:
#   ./scripts/run-flaky-detection.sh [--reruns N] [--pattern PATTERN] [--verbose]
#
# Examples:
#   ./scripts/run-flaky-detection.sh --reruns 20
#   ./scripts/run-flaky-detection.sh --pattern "auth" --reruns 15
#   ./scripts/run-flaky-detection.sh --verbose

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default values
RERUNS=10
PATTERN=""
VERBOSE=false

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --reruns)
      RERUNS="$2"
      shift 2
      ;;
    --pattern)
      PATTERN="$2"
      shift 2
      ;;
    --verbose)
      VERBOSE=true
      shift
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

echo -e "${BLUE}🔍 Flaky Test Detection${NC}\n"
echo -e "${YELLOW}Configuration:${NC}"
echo "  Reruns: $RERUNS"
echo "  Pattern: ${PATTERN:-"all tests"}"
echo "  Verbose: $VERBOSE"
echo ""

# Ensure node_modules exists
if [ ! -d "node_modules" ]; then
  echo -e "${YELLOW}Installing dependencies...${NC}"
  npm install
fi

# Build the detector if needed
if [ ! -f ".flaky-tests/detector-compiled.js" ]; then
  mkdir -p .flaky-tests
  echo -e "${YELLOW}Compiling detector...${NC}"
  npx tsc scripts/flaky-test-detector.ts --outDir .flaky-tests --skipLibCheck
fi

# Run the detector
echo -e "${YELLOW}Starting detection runs...${NC}\n"

npx ts-node \
  --project tsconfig.json \
  scripts/flaky-test-detector.ts \
  --reruns "$RERUNS" \
  ${PATTERN:+--pattern "$PATTERN"} \
  ${VERBOSE:+--verbose}

RESULT=$?

if [ $RESULT -eq 0 ]; then
  echo -e "\n${GREEN}✓ Detection complete${NC}"
  echo -e "📊 Results: .flaky-tests/results.json"
  echo -e "🔒 Quarantine: .flaky-tests/quarantine.json"
  echo -e "📈 Report: .flaky-tests/report.html"
else
  echo -e "\n${RED}✗ Detection failed with code $RESULT${NC}"
  exit $RESULT
fi

# Show summary
echo ""
echo -e "${BLUE}📋 Summary:${NC}"

if [ -f ".flaky-tests/results.json" ]; then
  FLAKY_COUNT=$(jq '.flakyTestCount' .flaky-tests/results.json)
  
  if [ "$FLAKY_COUNT" -eq 0 ]; then
    echo -e "${GREEN}✓ No flaky tests found${NC}"
  else
    echo -e "${RED}⚠️  $FLAKY_COUNT flaky tests detected${NC}"
    echo ""
    echo -e "${YELLOW}Top flaky tests:${NC}"
    jq -r '.details[] | "\(.testName) (\(.failureRate * 100 | tostring | split(".") | .[0])% failure rate)"' .flaky-tests/results.json | head -10
  fi
fi

exit 0
