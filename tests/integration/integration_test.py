import os
import sys
import time
import traceback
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


def register_user(driver, wait, name, email, password):
    wait.until(EC.element_to_be_clickable((By.ID, "tab-register"))).click()
    wait.until(EC.visibility_of_element_located((By.ID, "auth-name"))).send_keys(name)
    driver.find_element(By.ID, "auth-email").send_keys(email)
    driver.find_element(By.ID, "auth-password").send_keys(password)
    driver.find_element(By.ID, "auth-submit-btn").click()
    wait.until(EC.invisibility_of_element_located((By.ID, "auth-view")))
    wait.until(EC.visibility_of_element_located((By.ID, "workspace-view")))


def login_user(driver, wait, email, password):
    wait.until(EC.element_to_be_clickable((By.ID, "tab-login"))).click()
    wait.until(EC.visibility_of_element_located((By.ID, "auth-email"))).send_keys(email)
    driver.find_element(By.ID, "auth-password").send_keys(password)
    driver.find_element(By.ID, "auth-submit-btn").click()
    wait.until(EC.invisibility_of_element_located((By.ID, "auth-view")))
    wait.until(EC.visibility_of_element_located((By.ID, "workspace-view")))


def sign_out(driver, wait):
    wait.until(EC.element_to_be_clickable((By.ID, "logout-btn"))).click()
    wait.until(EC.visibility_of_element_located((By.ID, "auth-view")))


def test_todo_list():
    app_url = os.environ.get("APP_URL", "http://127.0.0.1:3000/index.html")
    driver = create_driver()
    wait = WebDriverWait(driver, 15)
    start = time.time()

    try:
        driver.get(app_url)
        wait.until(EC.visibility_of_element_located((By.ID, "auth-view")))

        password = "Password123"
        alice_email = f"selenium_{int(time.time() * 1000)}@example.test"
        register_user(driver, wait, "Selenium User", alice_email, password)

        task_input = wait.until(EC.visibility_of_element_located((By.ID, "task-input")))
        task_input.send_keys("Private persistent task")
        driver.find_element(By.ID, "add-task").click()
        task_list = wait.until(EC.presence_of_element_located((By.ID, "task-list")))
        wait.until(lambda browser: "Private persistent task" in task_list.text)
        assert "Delete" in task_list.text

        driver.refresh()
        wait.until(EC.visibility_of_element_located((By.ID, "workspace-view")))
        task_list = driver.find_element(By.ID, "task-list")
        wait.until(lambda browser: "Private persistent task" in task_list.text)
        print(f"{Colors.GREEN}Registration, local session, and task persistence passed.{Colors.RESET}")

        sign_out(driver, wait)
        bob_email = f"selenium_other_{int(time.time() * 1000)}@example.test"
        register_user(driver, wait, "Second User", bob_email, password)
        wait.until(EC.presence_of_element_located((By.ID, "task-list")))
        wait.until(lambda browser: not browser.find_elements(By.CSS_SELECTOR, "#task-list .task-item"))
        assert "Private persistent task" not in driver.find_element(By.ID, "task-list").text
        print(f"{Colors.GREEN}Separate account cannot see the first user's task.{Colors.RESET}")

        sign_out(driver, wait)
        login_user(driver, wait, alice_email, password)
        task_list = wait.until(EC.visibility_of_element_located((By.ID, "task-list")))
        wait.until(lambda browser: "Private persistent task" in task_list.text)
        task_item = driver.find_element(
            By.XPATH,
            "//li[contains(@class, 'task-item')][.//span[contains(@class, 'task-text') and text()='Private persistent task']]",
        )
        task_item.find_element(By.CSS_SELECTOR, ".delete-btn").click()
        wait.until(lambda browser: "Private persistent task" not in driver.find_element(By.ID, "task-list").text)
        print(f"{Colors.GREEN}Registered login and persistent task deletion passed.{Colors.RESET}")
        sign_out(driver, wait)

        print("\nTest Suites: 1 passed, 1 total")
        print("Tests:       3 workflow groups passed")
        print(f"Time:        {time.time() - start:.3f} s")
        return 0
    except Exception as exc:
        print(f"{Colors.RED}Integration test failed: {exc}{Colors.RESET}")
        traceback.print_exc()
        return 1
    finally:
        driver.quit()


if __name__ == "__main__":
    sys.exit(test_todo_list())
