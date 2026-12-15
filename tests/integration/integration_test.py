import os
import sys
import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


class Colors:
    GREEN = "\033[92m"
    RED = "\033[91m"
    RESET = "\033[0m"


def create_driver():
    """Creates a headless Chrome or Edge WebDriver via Selenium Manager."""
    browser = os.environ.get("BROWSER", "chrome").lower()
    if browser == "edge":
        options = webdriver.EdgeOptions()
        options.add_argument("--headless=new")
        return webdriver.Edge(options=options)

    try:
        options = webdriver.ChromeOptions()
        options.add_argument("--headless=new")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        return webdriver.Chrome(options=options)
    except Exception:
        options = webdriver.EdgeOptions()
        options.add_argument("--headless=new")
        return webdriver.Edge(options=options)


def test_todo_list():
    app_url = os.environ.get("APP_URL", "http://127.0.0.1:3000/index.html")
    driver = create_driver()
    wait = WebDriverWait(driver, 10)

    total_steps = 7
    passed_steps = 0
    start = time.time()

    try:
        # Step 1: Navigate to app and verify Auth Portal
        driver.get(app_url)
        driver.execute_script("localStorage.clear();")
        driver.refresh()
        demo_btn = wait.until(EC.element_to_be_clickable((By.ID, "demo-login-btn")))
        print("Step 1: Navigated to Auth Portal.")
        passed_steps += 1

        # Step 2: Sign in via Demo Account
        demo_btn.click()
        task_input = wait.until(EC.visibility_of_element_located((By.ID, "task-input")))
        print("Step 2: Authenticated into workspace and located input field.")
        passed_steps += 1

        # Step 3: Add a task
        print("Step 3: Clicking 'Add Task' button.")
        task_input.send_keys("New Task")
        add_btn = driver.find_element(By.ID, "add-task")
        add_btn.click()
        passed_steps += 1

        # Step 4: Verify task appears in task list
        task_list = wait.until(EC.presence_of_element_located((By.ID, "task-list")))
        wait.until(lambda d: "New Task" in task_list.text)
        print(f"Step 4: Current task list text after adding: {task_list.text}")
        assert "New Task" in task_list.text
        assert "Delete" in task_list.text
        print(f"{Colors.GREEN}Step 4 Passed: Task was successfully added.{Colors.RESET}")
        passed_steps += 1

        # Step 5: Verify session & task persistence across reload
        driver.refresh()
        task_list_after_reload = wait.until(EC.visibility_of_element_located((By.ID, "task-list")))
        assert "New Task" in task_list_after_reload.text
        print(f"{Colors.GREEN}Step 5 Passed: Auth session and task persisted across reload.{Colors.RESET}")
        passed_steps += 1

        # Step 6: Delete task
        print("Step 6: Clicking 'Delete' button for the task.")
        delete_btns = driver.find_elements(By.CSS_SELECTOR, ".delete-btn")
        for btn in delete_btns:
            parent_li = btn.find_element(By.XPATH, "./ancestor::li[1]")
            if "New Task" in parent_li.text:
                btn.click()
                break
        wait.until(lambda d: "New Task" not in d.find_element(By.ID, "task-list").text)
        print(f"{Colors.GREEN}Step 6 Passed: Task was successfully removed.{Colors.RESET}")
        passed_steps += 1

        # Step 7: Sign out returns to Auth Portal
        logout_btn = wait.until(EC.element_to_be_clickable((By.ID, "logout-btn")))
        logout_btn.click()
        wait.until(EC.visibility_of_element_located((By.ID, "auth-view")))
        print(f"{Colors.GREEN}Step 7 Passed: Sign out returned to Auth Portal.{Colors.RESET}")
        passed_steps += 1

        elapsed = time.time() - start
        print("\nTest Suites: 1 passed, 1 total")
        print(f"Tests:       {passed_steps} passed, {total_steps} total")
        print(f"Time:        {elapsed:.3f} s")
        return 0
    except Exception as exc:
        print(f"{Colors.RED}Integration test failed: {exc}{Colors.RESET}")
        return 1
    finally:
        driver.quit()


if __name__ == "__main__":
    sys.exit(test_todo_list())
