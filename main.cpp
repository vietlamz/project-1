#include <bits/stdc++.h>
using namespace std;

struct Agent {
    string phone;
    bool busy = false;
    long long seconds = 0;
};

vector<Agent> agents;
deque<int> idle;
deque<string> waiting;

bool isLeapYear(int year) {
    return year % 400 == 0 || (year % 4 == 0 && year % 100 != 0);
}

long long getTime(string date, string clock) {
    int year = 0;
    for (int i = 0; i < 4; i++) {
        year = year * 10 + (date[i] - '0');
    }
    int month = (date[5] - '0') * 10 + (date[6] - '0');
    int day = (date[8] - '0') * 10 + (date[9] - '0');
    int hour = (clock[0] - '0') * 10 + (clock[1] - '0');
    int minute = (clock[3] - '0') * 10 + (clock[4] - '0');
    int second = (clock[6] - '0') * 10 + (clock[7] - '0');
    long long days = 0;
    for (int y = 1; y < year; y++) {
        days += isLeapYear(y) ? 366 : 365;
    }
    int monthDays[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (isLeapYear(year)) monthDays[1] = 29;
    for (int m = 1; m < month; m++) {
        days += monthDays[m - 1];
    }
    days += day - 1;
    return days * 86400 + hour * 3600 + minute * 60 + second;
}

void receiveNext(int id) {
    agents[id].phone.clear();
    if (!waiting.empty()) {
        agents[id].phone = waiting.front();
        waiting.pop_front();
    } else {
        idle.push_back(id);
    }
}

void skipComments() {
    while (cin >> ws && cin.peek() == '#') {
        cin.ignore(numeric_limits<streamsize>::max(), '\n');
    }
}

int findActive(const string& phone) {
    for (int id = 1; id < (int)agents.size(); id++) {
        if (agents[id].phone == phone) return id;
    }
    return 0;
}

void waitUntil(long long now, long long& previous) {
    if (previous != -1) {
        for (int id = 1; id < (int)agents.size(); id++) {
            if (!agents[id].phone.empty())
                agents[id].seconds += now - previous;
        }
    }
    previous = now;
}

void callPhone(const string& phone, int capacity) {
    if (findActive(phone) || find(waiting.begin(), waiting.end(), phone) != waiting.end())
        return;
    if (!idle.empty()) {
        int id = idle.front();
        idle.pop_front();
        agents[id].phone = phone;
    } else if ((int)waiting.size() < capacity) {
        waiting.push_back(phone);
    }
}

void cancelCall(const string& phone) {
    auto queued = find(waiting.begin(), waiting.end(), phone);
    if (queued != waiting.end()) waiting.erase(queued);
}

void endCall(const string& phone) {
    int id = findActive(phone);
    if (id) receiveNext(id);
    else cancelCall(phone);
}

void setBusy(int id) {
    if (id < 1 || id >= (int)agents.size()) return;
    if (agents[id].busy || !agents[id].phone.empty()) return;
    agents[id].busy = true;
    idle.erase(find(idle.begin(), idle.end(), id));
}

void setReady(int id) {
    if (id < 1 || id >= (int)agents.size()) return;
    if (!agents[id].busy || !agents[id].phone.empty()) return;
    agents[id].busy = false;
    receiveNext(id);
}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(0);
    
    FILE* input = fopen("test.txt", "r");
    if (!input) {
        cerr << "Cannot open test.txt\n";
        return 1;
    }
    fclose(input);
    freopen("test.txt", "r", stdin);

    int count, capacity;
    skipComments();
    cin >> count >> capacity;
    agents.resize(count + 1);
    for (int id = 1; id <= count; id++) idle.push_back(id);

    string date, clock, command, argument;
    long long previous = -1;
    while (true) {
        skipComments();
        if (!(cin >> date >> clock >> command)) break;
        argument.clear();
        if (command != "WAIT") cin >> argument;
        waitUntil(getTime(date, clock), previous);

        if (command == "CALL") callPhone(argument, capacity);
        else if (command == "END") endCall(argument);
        else if (command == "CANCEL") cancelCall(argument);
        else if (command == "BUSY") setBusy(stoi(argument));
        else if (command == "READY") setReady(stoi(argument));
    }

    cout << fixed << setprecision(4);
    for (int id = 1; id <= count; id++) {
        cout << "Agent " << id << ": " << agents[id].seconds / 3600.0 << " hours\n";
    }
    return 0;
}
